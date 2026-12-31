package main

import (
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

// pelotaoNaPorta diz se quem responde na porta é um servidor do Pelotão de Blocos (o antigo do JOGAR.bat ou outra cópia deste programa).
func pelotaoNaPorta(port int) bool {
	cl := &http.Client{Timeout: 2 * time.Second}
	r, err := cl.Get(fmt.Sprintf("http://127.0.0.1:%d/", port))
	if err != nil {
		return false
	}
	defer r.Body.Close()
	b, _ := io.ReadAll(io.LimitReader(r.Body, 256<<10))
	s := string(b)
	return strings.Contains(s, "<title>Pelotão de Blocos") || strings.Contains(s, "<title>Pelot&atilde;o de Blocos")
}

func portaLivre(port int) bool {
	ln, err := net.Listen("tcp", fmt.Sprintf("0.0.0.0:%d", port))
	if err != nil {
		return false
	}
	ln.Close()
	return true
}

// liberarPorta fecha um servidor antigo do Pelotão que esteja segurando a porta, para o endereço do jogo ficar sempre o mesmo.
// Nunca fecha outro programa: só se a página da porta for a do Pelotão e o programa for o node (JOGAR.bat) ou o próprio Pelotão.
func liberarPorta(port int) {
	if portaLivre(port) || !pelotaoNaPorta(port) {
		return
	}
	pid := listenerPID(port)
	if pid == 0 {
		return
	}
	name := processName(pid)
	ours := name == "node.exe" || name == "node" || strings.Contains(name, "pelotao")
	if !ours {
		fmt.Printf("  Outra janela do jogo (%s) está usando a porta %d. Feche essa janela para o endereço ficar sempre o mesmo.\n\n", name, port)
		return
	}
	if !killPID(pid) {
		return
	}
	for i := 0; i < 30 && !portaLivre(port); i++ {
		time.Sleep(200 * time.Millisecond)
	}
	if portaLivre(port) {
		fmt.Println("  Fechei uma versão antiga do jogo que estava aberta neste PC.")
		fmt.Println()
	}
}

// avisarSeEnderecoMudou guarda o endereço e avisa quando ele muda (o ícone do celular aponta para o endereço antigo).
func avisarSeEnderecoMudou(url string) {
	dir := filepath.Dir(cacheDir())
	if cacheDir() == "" || url == "" || strings.Contains(url, "localhost") {
		return
	}
	f := filepath.Join(dir, "ultimo-endereco.txt")
	old, _ := os.ReadFile(f)
	os.WriteFile(f, []byte(url), 0644)
	o := strings.TrimSpace(string(old))
	if o != "" && o != url {
		fmt.Println()
		fmt.Println("  ATENÇÃO: o endereço do jogo mudou. Antes era " + o)
		fmt.Println("  Quem pôs o ícone do jogo na tela do celular precisa abrir o")
		fmt.Println("  endereço novo e pôr o ícone de novo.")
	}
}

// parseNetstat lê a saída do "netstat -ano" (qualquer idioma) e devolve o processo que escuta na porta.
func parseNetstat(out string, port int) int {
	suf := ":" + strconv.Itoa(port)
	for _, line := range strings.Split(out, "\n") {
		f := strings.Fields(line)
		if len(f) != 5 || !strings.HasPrefix(strings.ToUpper(f[0]), "TCP") {
			continue
		}
		if !strings.HasSuffix(f[1], suf) || !strings.HasSuffix(f[2], ":0") {
			continue
		}
		pid, err := strconv.Atoi(f[4])
		if err == nil && pid > 4 && pid != os.Getpid() {
			return pid
		}
	}
	return 0
}
