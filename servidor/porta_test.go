package main

import "testing"

func TestParseNetstat(t *testing.T) {
	out := "\r\nConexões ativas\r\n\r\n  Proto  Endereço local         Endereço externo       Estado         PID\r\n  TCP    0.0.0.0:135            0.0.0.0:0              ESCUTANDO       1104\r\n  TCP    192.168.1.6:58080      20.1.2.3:443           ESTABELECIDA    777\r\n  TCP    0.0.0.0:8080           0.0.0.0:0              ESCUTANDO       5412\r\n  TCP    [::]:8081              [::]:0                 LISTENING       999\r\n"
	if p := parseNetstat(out, 8080); p != 5412 {
		t.Fatalf("8080 -> %d", p)
	}
	if p := parseNetstat(out, 8081); p != 999 {
		t.Fatalf("8081 -> %d", p)
	}
	if p := parseNetstat(out, 8443); p != 0 {
		t.Fatalf("8443 -> %d", p)
	}
}
