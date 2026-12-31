// Pelotão de Blocos - servidor de casa.
// Serve o jogo na rede Wi-Fi e faz as salas (WebSocket) para todos os aparelhos da casa, sem conta.
package main

import (
	"bufio"
	"crypto/sha1"
	"crypto/sha256"
	"embed"
	"encoding/base64"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"io/fs"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
	"sync"
	"time"
)

//go:embed web
var webFS embed.FS

type client struct {
	id   string
	room *room
	conn net.Conn
	out  chan []byte
	pres json.RawMessage
}

type room struct {
	name    string
	clients map[string]*client
}

var (
	mu      sync.Mutex
	rooms   = map[string]*room{}
	nextID  = 1
	baseURL = ""
	allURLs = []string{}
)

var cgnat = &net.IPNet{IP: net.IPv4(100, 64, 0, 0), Mask: net.CIDRMask(10, 32)}

func isVirtualName(name string) bool {
	n := strings.ToLower(name)
	for _, w := range []string{"virtual", "vethernet", "vmware", "vbox", "virtualbox", "docker", "wsl", "hyper-v", "tailscale", "zerotier", "hamachi", "vpn", "tap", "tun", "wireguard", "radmin", "loopback", "bluetooth"} {
		if strings.Contains(n, w) {
			return true
		}
	}
	return strings.HasPrefix(n, "br-") || strings.HasPrefix(n, "veth")
}

// endereços da rede de casa: primeiro o que o PC usa para sair (Wi-Fi/cabo), depois os outros privados
func lanIPs() []string {
	seen := map[string]bool{}
	var out []string
	add := func(list *[]string, ip string) {
		if !seen[ip] {
			seen[ip] = true
			*list = append(*list, ip)
		}
	}
	if c, err := net.Dial("udp", "192.168.255.255:9"); err == nil {
		if ua, ok := c.LocalAddr().(*net.UDPAddr); ok && ua.IP.To4() != nil && ua.IP.IsPrivate() && !cgnat.Contains(ua.IP) {
			add(&out, ua.IP.String())
		}
		c.Close()
	}
	if c, err := net.Dial("udp", "8.8.8.8:80"); err == nil {
		if ua, ok := c.LocalAddr().(*net.UDPAddr); ok && ua.IP.To4() != nil && ua.IP.IsPrivate() && !cgnat.Contains(ua.IP) {
			add(&out, ua.IP.String())
		}
		c.Close()
	}
	ifs, _ := net.Interfaces()
	var p192, pOther []string
	for _, in := range ifs {
		if in.Flags&net.FlagUp == 0 || in.Flags&net.FlagLoopback != 0 {
			continue
		}
		virtual := isVirtualName(in.Name)
		addrs, _ := in.Addrs()
		for _, a := range addrs {
			ipn, ok := a.(*net.IPNet)
			if !ok || ipn.IP.To4() == nil || ipn.IP.IsLinkLocalUnicast() || ipn.IP.IsLoopback() {
				continue
			}
			ip := ipn.IP.String()
			if cgnat.Contains(ipn.IP) || !ipn.IP.IsPrivate() || virtual {
				continue
			}
			if strings.HasPrefix(ip, "192.168.") {
				p192 = append(p192, ip)
			} else {
				pOther = append(pOther, ip)
			}
		}
	}
	for _, ip := range p192 {
		add(&out, ip)
	}
	for _, ip := range pOther {
		add(&out, ip)
	}
	// nada da rede de casa: mostra os outros privados (até de adaptadores virtuais) como última opção
	if len(out) == 0 {
		for _, in := range ifs {
			addrs, _ := in.Addrs()
			for _, a := range addrs {
				if ipn, ok := a.(*net.IPNet); ok && ipn.IP.To4() != nil && ipn.IP.IsPrivate() && !ipn.IP.IsLoopback() {
					add(&out, ipn.IP.String())
				}
			}
		}
	}
	return out
}

func send(c *client, v interface{}) {
	b, _ := json.Marshal(v)
	select {
	case c.out <- b:
	default: // aparelho lento: pula esta atualização
	}
}

func handleWS(w http.ResponseWriter, r *http.Request) {
	if !strings.EqualFold(r.Header.Get("Upgrade"), "websocket") {
		http.Error(w, "websocket", 400)
		return
	}
	key := r.Header.Get("Sec-WebSocket-Key")
	name := r.URL.Query().Get("room")
	if len(name) == 0 || len(name) > 48 {
		name = "lobby"
	}
	hj, ok := w.(http.Hijacker)
	if !ok {
		return
	}
	conn, brw, err := hj.Hijack()
	if err != nil {
		return
	}
	h := sha1.Sum([]byte(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"))
	acc := base64.StdEncoding.EncodeToString(h[:])
	brw.WriteString("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + acc + "\r\n\r\n")
	brw.Flush()

	mu.Lock()
	rm := rooms[name]
	if rm == nil {
		rm = &room{name: name, clients: map[string]*client{}}
		rooms[name] = rm
	}
	c := &client{id: fmt.Sprintf("p%d", nextID), room: rm, conn: conn, out: make(chan []byte, 64), pres: json.RawMessage("{}")}
	nextID++
	type pe struct {
		ID string          `json:"id"`
		P  json.RawMessage `json:"p"`
	}
	list := []pe{}
	for _, o := range rm.clients {
		list = append(list, pe{o.id, o.pres})
	}
	rm.clients[c.id] = c
	mu.Unlock()
	go writer(c)
	send(c, map[string]interface{}{"t": "hello", "id": c.id, "list": list})
	reader(c, brw.Reader)

	mu.Lock()
	delete(rm.clients, c.id)
	for _, o := range rm.clients {
		send(o, map[string]interface{}{"t": "left", "id": c.id})
	}
	if len(rm.clients) == 0 {
		delete(rooms, name)
	}
	mu.Unlock()
	close(c.out)
	conn.Close()
}

func writer(c *client) {
	for b := range c.out {
		if err := writeFrame(c.conn, 1, b); err != nil {
			c.conn.Close()
			for range c.out {
			}
			return
		}
	}
}

func writeFrame(w io.Writer, op byte, b []byte) error {
	hdr := []byte{0x80 | op}
	n := len(b)
	switch {
	case n < 126:
		hdr = append(hdr, byte(n))
	case n < 65536:
		hdr = append(hdr, 126, byte(n>>8), byte(n))
	default:
		hdr = append(hdr, 127)
		var l [8]byte
		binary.BigEndian.PutUint64(l[:], uint64(n))
		hdr = append(hdr, l[:]...)
	}
	if _, err := w.Write(append(hdr, b...)); err != nil {
		return err
	}
	return nil
}

func reader(c *client, br *bufio.Reader) {
	var msg []byte
	for {
		c.conn.SetReadDeadline(time.Now().Add(90 * time.Second))
		var h [2]byte
		if _, err := io.ReadFull(br, h[:]); err != nil {
			return
		}
		fin, op, masked := h[0]&0x80 != 0, h[0]&0x0f, h[1]&0x80 != 0
		n := uint64(h[1] & 0x7f)
		if n == 126 {
			var l [2]byte
			if _, err := io.ReadFull(br, l[:]); err != nil {
				return
			}
			n = uint64(binary.BigEndian.Uint16(l[:]))
		} else if n == 127 {
			var l [8]byte
			if _, err := io.ReadFull(br, l[:]); err != nil {
				return
			}
			n = binary.BigEndian.Uint64(l[:])
		}
		if n > 1<<20 {
			return
		}
		var mask [4]byte
		if masked {
			if _, err := io.ReadFull(br, mask[:]); err != nil {
				return
			}
		}
		p := make([]byte, n)
		if _, err := io.ReadFull(br, p); err != nil {
			return
		}
		if masked {
			for i := range p {
				p[i] ^= mask[i%4]
			}
		}
		switch op {
		case 8:
			return
		case 9:
			writeFrame(c.conn, 10, p)
			continue
		case 10:
			continue
		}
		msg = append(msg, p...)
		if !fin {
			continue
		}
		handleMsg(c, msg)
		msg = nil
	}
}

func handleMsg(c *client, b []byte) {
	var m struct {
		T string          `json:"t"`
		P json.RawMessage `json:"p"`
	}
	if json.Unmarshal(b, &m) != nil || m.T != "p" || len(m.P) > 65536 {
		return
	}
	mu.Lock()
	c.pres = m.P
	for _, o := range c.room.clients {
		if o != c {
			send(o, map[string]interface{}{"t": "up", "id": c.id, "p": m.P})
		}
	}
	mu.Unlock()
}

// ---------- atualização automática pelo GitHub ----------
const serverVersion = 6
const repoRaw = "https://raw.githubusercontent.com/marcuslioba/pelotao-de-blocos/main/"
const zipURL = "https://github.com/marcuslioba/pelotao-de-blocos/raw/main/casa/PelotaoDeBlocos-casa.zip"

type manifest struct {
	Version string            `json:"version"`
	Server  int               `json:"server"`
	Files   map[string]string `json:"files"`
}

var safeName = regexp.MustCompile(`^[a-zA-Z0-9._-]{1,64}$`)

func cacheDir() string {
	exe, err := os.Executable()
	if err != nil {
		return ""
	}
	return filepath.Join(filepath.Dir(exe), "jogo-atualizado")
}

func fileSHA(path string) string {
	b, err := os.ReadFile(path)
	if err != nil {
		return ""
	}
	h := sha256.Sum256(b)
	return hex.EncodeToString(h[:])
}

func fetch(url string, max int64) ([]byte, error) {
	to := 30 * time.Second
	if strings.HasSuffix(url, "manifest.json") {
		to = 7 * time.Second
	}
	cl := &http.Client{Timeout: to}
	resp, err := cl.Get(url + "?t=" + fmt.Sprint(time.Now().Unix()))
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return nil, fmt.Errorf("HTTP %d", resp.StatusCode)
	}
	return io.ReadAll(io.LimitReader(resp.Body, max))
}

func cacheValid(dir string) (*manifest, bool) {
	b, err := os.ReadFile(filepath.Join(dir, "manifest.json"))
	if err != nil {
		return nil, false
	}
	var m manifest
	if json.Unmarshal(b, &m) != nil || len(m.Files) == 0 {
		return nil, false
	}
	for name, sum := range m.Files {
		if !safeName.MatchString(name) || fileSHA(filepath.Join(dir, name)) != sum {
			return nil, false
		}
	}
	return &m, true
}

// baixa a versão nova do jogo (se tiver internet). Devolve a pasta a usar, ou "" para a versão de dentro do programa.
func updateGame() string {
	dir := cacheDir()
	if dir == "" {
		return ""
	}
	old, okOld := cacheValid(dir)
	fmt.Println("  Procurando atualização do jogo...")
	b, err := fetch(repoRaw+"web/manifest.json", 1<<20)
	var m manifest
	if err != nil || json.Unmarshal(b, &m) != nil || len(m.Files) == 0 {
		if okOld {
			fmt.Println("  Sem internet agora: usando a versão " + old.Version + " salva no PC.")
			return dir
		}
		fmt.Println("  Sem internet agora: usando a versão que veio no programa.")
		return ""
	}
	if okOld && old.Version == m.Version {
		fmt.Println("  O jogo já está na versão mais nova (" + m.Version + ").")
		return dir
	}
	os.MkdirAll(dir, 0755)
	for name, sum := range m.Files {
		if !safeName.MatchString(name) || len(sum) != 64 {
			fmt.Println("  Atualização com arquivo estranho; ignorei.")
			if okOld {
				return dir
			}
			return ""
		}
		dst := filepath.Join(dir, name)
		if fileSHA(dst) == sum {
			continue
		}
		data, err := fetch(repoRaw+"web/"+name, 32<<20)
		h := sha256.Sum256(data)
		if err != nil || hex.EncodeToString(h[:]) != sum {
			fmt.Println("  Não consegui baixar tudo agora: usando a versão anterior.")
			if okOld {
				return dir
			}
			return ""
		}
		tmp := dst + ".novo"
		if os.WriteFile(tmp, data, 0644) != nil || os.Rename(tmp, dst) != nil {
			fmt.Println("  Não consegui salvar a atualização nesta pasta.")
			return ""
		}
	}
	mb, _ := json.MarshalIndent(m, "", "  ")
	// apaga arquivos de versões antigas que saíram do jogo
	if ents, err := os.ReadDir(dir); err == nil {
		for _, e := range ents {
			if _, ok := m.Files[e.Name()]; !ok && e.Name() != "manifest.json" && !e.IsDir() && safeName.MatchString(e.Name()) {
				os.Remove(filepath.Join(dir, e.Name()))
			}
		}
	}
	os.WriteFile(filepath.Join(dir, "manifest.json"), mb, 0644)
	if _, ok := cacheValid(dir); !ok {
		return ""
	}
	fmt.Println("  Jogo atualizado para a versão " + m.Version + ".")
	if m.Server > serverVersion {
		fmt.Println()
		fmt.Println("  Há um programa novo do servidor. Quando puder, baixe:")
		fmt.Println("      " + zipURL)
	}
	return dir
}

func openBrowser(url string) {
	switch runtime.GOOS {
	case "windows":
		exec.Command("cmd", "/c", "start", "", url).Start()
	case "darwin":
		exec.Command("open", url).Start()
	default:
		exec.Command("xdg-open", url).Start()
	}
}

func main() {
	keepAwake()
	fmt.Println()
	var files http.Handler
	if d := updateGame(); d != "" {
		files = http.FileServer(http.Dir(d))
	} else {
		sub, _ := fs.Sub(webFS, "web")
		files = http.FileServer(http.FS(sub))
	}
	fmt.Println()
	mux := http.NewServeMux()
	mux.HandleFunc("/ws", handleWS)
	mux.HandleFunc("/ip", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		urlMu.RLock()
		b := baseURL
		urlMu.RUnlock()
		w.Write([]byte(b))
	})
	mux.HandleFunc("/https", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		fmt.Fprintf(w, "%d", httpsPort)
	})
	mux.HandleFunc("/ips", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Content-Type", "application/json")
		urlMu.RLock()
		a := allURLs
		urlMu.RUnlock()
		json.NewEncoder(w).Encode(a)
	})
	myDir := ""
	if exe, err := os.Executable(); err == nil {
		myDir = filepath.Join(filepath.Dir(exe), "sons-personalizados")
	}
	if n := countCustom(myDir); n > 0 {
		fmt.Printf("  Usando %d som(ns) da pasta sons-personalizados.\n\n", n)
	}
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-cache")
		// sons do próprio jogador: um .mp3 com o mesmo nome na pasta sons-personalizados troca o som do jogo
		name := strings.TrimPrefix(r.URL.Path, "/")
		if myDir != "" && strings.HasSuffix(name, ".mp3") && safeName.MatchString(name) {
			f := filepath.Join(myDir, name)
			if st, err := os.Stat(f); err == nil && !st.IsDir() {
				http.ServeFile(w, r, f)
				return
			}
		}
		files.ServeHTTP(w, r)
	})

	liberarPorta(8080)
	port := 8080
	var ln net.Listener
	var err error
	for ; port < 8100; port++ {
		ln, err = net.Listen("tcp", fmt.Sprintf("0.0.0.0:%d", port))
		if err == nil {
			break
		}
	}
	if ln == nil {
		fmt.Println("Não consegui abrir uma porta de rede (8080 a 8099). Feche outros programas e tente de novo.")
		fmt.Println("Aperte Enter para sair.")
		bufio.NewReader(os.Stdin).ReadString('\n')
		return
	}
	ips := lanIPs()
	host := "localhost"
	if len(ips) > 0 {
		host = ips[0]
	}
	baseURL = fmt.Sprintf("http://%s:%d/", host, port)
	for _, ip := range ips {
		allURLs = append(allURLs, fmt.Sprintf("http://%s:%d/", ip, port))
	}
	fmt.Println("==============================================")
	fmt.Println("  PELOTÃO DE BLOCOS - servidor de casa ligado")
	fmt.Println("==============================================")
	fmt.Println()
	fmt.Println("  Nos outros aparelhos da mesma Wi-Fi, abra:")
	fmt.Println()
	fmt.Println("      " + baseURL)
	if len(ips) == 0 {
		printNoWifi()
	} else {
		avisarSeEnderecoMudou(baseURL)
	}
	if len(ips) > 1 {
		fmt.Println()
		fmt.Println("  Se não abrir, tente:")
		for _, ip := range ips[1:] {
			fmt.Printf("      http://%s:%d/\n", ip, port)
		}
	}
	fmt.Println()
	fmt.Println("  Se nenhum abrir: no Windows, deixe a Wi-Fi como \"Rede privada\"")
	fmt.Println("  e permita o jogo no Firewall (veja o LEIA-ME).")
	fmt.Println()
	fmt.Println("  Deixe esta janela aberta enquanto jogam.")
	fmt.Println("  Para desligar, feche esta janela.")
	fmt.Println()
	if os.Getenv("PDB_NO_BROWSER") == "" {
		go func() { time.Sleep(700 * time.Millisecond); openBrowser(baseURL) }()
	}
	if len(ips) == 0 {
		host = ""
	}
	serveTLS(mux, ips)
	if httpsPort > 0 && len(ips) > 0 {
		fmt.Printf("  Microfone no celular (aceite o aviso de segurança uma vez):\n      https://%s:%d/\n\n", ips[0], httpsPort)
	}
	go watchNetwork(port, host)
	if err := http.Serve(ln, mux); err != nil {
		fmt.Println("Erro:", err)
		bufio.NewReader(os.Stdin).ReadString('\n')
	}
}

var urlMu sync.RWMutex

func printNoWifi() {
	fmt.Println()
	fmt.Println("  !!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!")
	fmt.Println("  !!  ATENÇÃO: este PC está FORA da Wi-Fi.                   !!")
	fmt.Println("  !!  A TV e os celulares não vão achar o jogo.              !!")
	fmt.Println("  !!  Conecte o PC na Wi-Fi de casa: o endereço aparece aqui. !!")
	fmt.Println("  !!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!")
	fmt.Println()
}

// confere a rede a cada 10 segundos e avisa se o endereço mudou ou o PC saiu da Wi-Fi
func watchNetwork(port int, host string) {
	cur := host
	for {
		time.Sleep(10 * time.Second)
		ips := lanIPs()
		if len(ips) == 0 {
			if cur != "" {
				printNoWifi()
				cur = ""
			}
			continue
		}
		if ips[0] == cur {
			continue
		}
		cur = ips[0]
		urlMu.Lock()
		baseURL = fmt.Sprintf("http://%s:%d/", cur, port)
		allURLs = nil
		for _, ip := range ips {
			allURLs = append(allURLs, fmt.Sprintf("http://%s:%d/", ip, port))
		}
		b := baseURL
		urlMu.Unlock()
		fmt.Println()
		fmt.Println("==============================================")
		fmt.Println("  Wi-Fi conectada. Na TV e nos celulares, abra:")
		fmt.Println()
		fmt.Println("      " + b)
		fmt.Println("==============================================")
		fmt.Println()
	}
}

func countCustom(dir string) int {
	if dir == "" {
		return 0
	}
	ents, err := os.ReadDir(dir)
	if err != nil {
		return 0
	}
	n := 0
	for _, e := range ents {
		if !e.IsDir() && strings.HasSuffix(e.Name(), ".mp3") && safeName.MatchString(e.Name()) {
			n++
		}
	}
	return n
}
