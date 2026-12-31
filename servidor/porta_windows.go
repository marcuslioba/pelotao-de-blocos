//go:build windows

package main

import (
	"os/exec"
	"strconv"
	"strings"
	"syscall"
)

func hiddenCmd(name string, args ...string) *exec.Cmd {
	c := exec.Command(name, args...)
	c.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	return c
}

// listenerPID acha o programa que está escutando na porta (netstat funciona em qualquer idioma do Windows).
func listenerPID(port int) int {
	out, err := hiddenCmd("netstat", "-ano", "-p", "TCP").Output()
	if err != nil {
		out = nil
	}
	o6, _ := hiddenCmd("netstat", "-ano", "-p", "TCPv6").Output()
	out = append(out, o6...)
	return parseNetstat(string(out), port)
}

// processName devolve o nome do programa (ex.: node.exe) pelo número do processo.
func processName(pid int) string {
	out, err := hiddenCmd("tasklist", "/FI", "PID eq "+strconv.Itoa(pid), "/FO", "CSV", "/NH").Output()
	if err != nil {
		return ""
	}
	s := strings.TrimSpace(string(out))
	if !strings.HasPrefix(s, "\"") {
		return ""
	}
	if i := strings.Index(s[1:], "\""); i > 0 {
		return strings.ToLower(s[1 : 1+i])
	}
	return ""
}

func killPID(pid int) bool {
	return hiddenCmd("taskkill", "/PID", strconv.Itoa(pid), "/T", "/F").Run() == nil
}
