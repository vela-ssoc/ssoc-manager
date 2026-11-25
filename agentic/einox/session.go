package einox

type Session struct {
	ThreadID  string    `json:"thread_id"`
	RunID     string    `json:"run_id"`
	MessageID string    `json:"message_id"`
	Emit      *AGUIEmit `json:"-"`
}
