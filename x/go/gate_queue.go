package main

const (
	gateQueueScript   = "script/gate-queue.sh"
	gateQueueReady    = "turn"
	gateQueueHeld     = "GATE_QUEUE_HELD"
	gateQueueDeadline = 75
	// the script's words at that deadline, for a run whose exit another wrapper hides
	gateQueueLate = "deadline passed, nothing ran"
)
