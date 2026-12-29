//go:build windows

package main

import (
	"runtime"
	"syscall"
	"time"
)

// keepAwake impede o Windows de dormir enquanto o programa do jogo estiver aberto.
func keepAwake() {
	go func() {
		runtime.LockOSThread()
		proc := syscall.NewLazyDLL("kernel32.dll").NewProc("SetThreadExecutionState")
		if proc.Find() != nil {
			return
		}
		const esContinuous, esSystemRequired = 0x80000000, 0x00000001
		proc.Call(uintptr(esContinuous | esSystemRequired))
		for {
			time.Sleep(30 * time.Second)
			proc.Call(uintptr(esContinuous | esSystemRequired))
		}
	}()
}
