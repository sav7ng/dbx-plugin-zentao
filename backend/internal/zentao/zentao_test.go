package zentao

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func TestBuildBaseURL(t *testing.T) {
	cases := []struct {
		scheme, host, path, want string
		port                     int
		wantErr                  bool
	}{
		{"http", "127.0.0.1", "/", "http://127.0.0.1:8080", 8080, false},
		{"http", "127.0.0.1", "zentao/", "http://127.0.0.1/zentao", 80, false},
		{"http", "https://zentao.example.com:8443/zentao/index.php", "/", "https://zentao.example.com:8443/zentao", 80, false},
		{"https", "zentao.example.com", "/", "https://zentao.example.com", 443, false},
		{"ftp", "example.com", "/", "", 21, true},
		{"http", "", "/", "", 80, true},
	}
	for _, tc := range cases {
		got, err := BuildBaseURL(tc.scheme, tc.host, tc.port, tc.path)
		if tc.wantErr {
			if err == nil {
				t.Errorf("BuildBaseURL(%q,%q,%d,%q) expected error, got %q", tc.scheme, tc.host, tc.port, tc.path, got)
			}
			continue
		}
		if err != nil {
			t.Errorf("BuildBaseURL(%q,%q,%d,%q) unexpected error: %v", tc.scheme, tc.host, tc.port, tc.path, err)
			continue
		}
		if got != tc.want {
			t.Errorf("BuildBaseURL = %q, want %q", got, tc.want)
		}
	}
}

func TestFlexDecoders(t *testing.T) {
	var sample struct {
		ID     FlexInt    `json:"id"`
		Hours  FlexFloat  `json:"hours"`
		Hours2 FlexFloat  `json:"hours2"`
		Name   FlexString `json:"name"`
		Status FlexString `json:"status"`
		Role   FlexLabel  `json:"role"`
		User1  FlexUser   `json:"user1"`
		User2  FlexUser   `json:"user2"`
		Empty  FlexInt    `json:"empty"`
	}
	raw := `{"id":"42","hours":"3.5","hours2":"2.5h","name":123,"status":{"code":"active","name":"激活"},"role":{"code":"dev","name":"研发"},"user1":"alice","user2":{"id":"9","account":"bob","realname":"Bob Lin"},"empty":[]}`
	if err := json.Unmarshal([]byte(raw), &sample); err != nil {
		t.Fatalf("unmarshal failed: %v", err)
	}
	if sample.ID != 42 || sample.Hours != 3.5 || sample.Hours2 != 2.5 || sample.Name != "123" || sample.Empty != 0 {
		t.Fatalf("unexpected flex values: %+v", sample)
	}
	if sample.Status != "active" {
		t.Fatalf("FlexString object = %q, want %q", sample.Status, "active")
	}
	if sample.Role != "研发" {
		t.Fatalf("FlexLabel object = %q, want %q", sample.Role, "研发")
	}
	if sample.User1.Account != "alice" || sample.User2.Display() != "Bob Lin" {
		t.Fatalf("unexpected flex users: %+v %+v", sample.User1, sample.User2)
	}

	// PHP associative map decoded as slice.
	items := DecodeFlexibleList[struct{ ID FlexInt }](json.RawMessage(`{"1":{"id":"1"},"2":{"id":2}}`))
	if len(items) != 2 {
		t.Fatalf("expected 2 items from map, got %d", len(items))
	}
}

func TestRedact(t *testing.T) {
	msg := "login failed for password=my-secret-pass token=tok-xyz-123"
	got := Redact(msg, "my-secret-pass", "tok-xyz-123")
	if strings.Contains(got, "my-secret-pass") || strings.Contains(got, "tok-xyz-123") {
		t.Fatalf("secret leaked in redacted output: %q", got)
	}
}

func TestDualAPIClientAuthAndRetry(t *testing.T) {
	var tokenCalls int32
	var restCalls int32
	var pageCalls int32

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.URL.Path == "/api.php/v1/tokens" && r.Method == http.MethodPost:
			n := atomic.AddInt32(&tokenCalls, 1)
			w.Header().Set("Content-Type", "application/json")
			if n == 1 {
				_, _ = w.Write([]byte(`{"token":"old-token"}`))
			} else {
				_, _ = w.Write([]byte(`{"token":"new-token"}`))
			}
			return
		case r.URL.Path == "/api.php/v1/user":
			atomic.AddInt32(&restCalls, 1)
			if r.Header.Get("Token") == "old-token" {
				w.WriteHeader(http.StatusUnauthorized)
				_, _ = w.Write([]byte(`{"error":"expired"}`))
				return
			}
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"profile":{"id":7,"account":"tester","realname":"Tester"}}`))
			return
		case r.URL.Path == "/api.php/v1/product/5" && r.Method == http.MethodDelete:
			w.WriteHeader(http.StatusNotFound)
			return
		case r.URL.Path == "/api.php/v1/products/5" && r.Method == http.MethodDelete:
			_, _ = w.Write([]byte(`{"message":"success"}`))
			return
		case r.URL.Path == "/index.php":
			m := r.URL.Query().Get("m")
			f := r.URL.Query().Get("f")
			if m == "api" && f == "getSessionID" {
				inner, _ := json.Marshal(map[string]any{
					"sessionName": "zentaosid",
					"sessionID":   "sid-123",
					"rand":        4242,
				})
				_ = json.NewEncoder(w).Encode(map[string]any{"status": "success", "data": string(inner), "md5": "abc"})
				return
			}
			if m == "user" && f == "login" {
				_ = r.ParseForm()
				want := md5Hex(md5Hex("secret123") + "4242")
				if r.FormValue("password") == want {
					_ = json.NewEncoder(w).Encode(map[string]any{"status": "success", "user": map[string]any{"account": "tester"}})
				} else {
					_ = json.NewEncoder(w).Encode(map[string]any{"status": "fail", "reason": "bad password"})
				}
				return
			}
			if m == "my" && f == "todo" {
				n := atomic.AddInt32(&pageCalls, 1)
				if n == 1 {
					_, _ = w.Write([]byte(`<!doctype html><html><form action="m=user&f=login">login</form></html>`))
					return
				}
				inner, _ := json.Marshal(map[string]any{
					"todos":      []map[string]any{{"id": "1", "name": "Standup", "status": "wait"}},
					"waitCount":  1,
					"doingCount": 0,
				})
				_ = json.NewEncoder(w).Encode(map[string]any{"status": "success", "data": string(inner)})
				return
			}
		}
		http.NotFound(w, r)
	}))
	defer srv.Close()

	cfg := EndpointConfig{
		BaseURL:  srv.URL,
		Username: "tester",
		Password: "secret123",
		Timeout:  5 * time.Second,
	}
	client, err := NewClient(cfg)
	if err != nil {
		t.Fatalf("NewClient: %v", err)
	}
	ctx := context.Background()

	// REST 401 refresh retry
	body, apiErr := client.RestRequest(ctx, http.MethodGet, "/user", nil)
	if apiErr != nil {
		t.Fatalf("RestRequest /user failed: %v", apiErr)
	}
	if !strings.Contains(string(body), "tester") {
		t.Fatalf("unexpected /user body: %s", body)
	}
	if atomic.LoadInt32(&tokenCalls) != 2 || atomic.LoadInt32(&restCalls) != 2 {
		t.Fatalf("expected 401 refresh retry (tokenCalls=%d, restCalls=%d)", tokenCalls, restCalls)
	}

	// REST 404 singular/plural fallback
	if _, apiErr := client.RestRequestWithFallback(ctx, http.MethodDelete, "/product/5", "/products/5", nil); apiErr != nil {
		t.Fatalf("fallback delete failed: %v", apiErr)
	}

	// Built-in JSON double-encoded envelope + HTML login retry
	data, apiErr := client.PageGet(ctx, "my", "todo", []QueryParam{{Key: "type", Value: "all"}})
	if apiErr != nil {
		t.Fatalf("PageGet my/todo failed: %v", apiErr)
	}
	if !strings.Contains(string(data), "Standup") {
		t.Fatalf("unexpected my/todo data: %s", data)
	}
}

func TestEncodeOrderedQuery(t *testing.T) {
	got := EncodeOrderedQuery(
		QueryParam{Key: "m", Value: "my"},
		QueryParam{Key: "f", Value: "work"},
		QueryParam{Key: "mode", Value: "task"},
		QueryParam{Key: "type", Value: "assignedTo"},
		QueryParam{Key: "param", Value: "0"},
		QueryParam{Key: "orderBy", Value: "id_desc"},
		QueryParam{Key: "recTotal", Value: "0"},
		QueryParam{Key: "recPerPage", Value: "50"},
		QueryParam{Key: "pageID", Value: "1"},
		QueryParam{Key: "t", Value: "json"},
	)
	want := "m=my&f=work&mode=task&type=assignedTo&param=0&orderBy=id_desc&recTotal=0&recPerPage=50&pageID=1&t=json"
	if got != want {
		t.Fatalf("EncodeOrderedQuery = %q, want %q", got, want)
	}
}

func TestJSONLoginPayloadDetectionAndTokenReuse(t *testing.T) {
	// JSON-wrapped login screen must yield ErrAuth instead of empty success.
	loginInner, _ := json.Marshal(map[string]any{"title": "用户登录 - 禅道", "verifyRand": 1234})
	loginBody, _ := json.Marshal(map[string]any{"status": "success", "data": string(loginInner)})
	if _, err := decodePageEnvelope(loginBody, nil); err == nil || err.Code != ErrAuth {
		t.Fatalf("expected ErrAuth for JSON login payload, got %v", err)
	}

	// Tier 2: REST v1 token should be reused as zentaosid for PageGet without calling m=user&f=login.
	var sawFormLogin int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api.php/v1/tokens":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"token":"rest-as-sid-999"}`))
			return
		case "/index.php":
			m := r.URL.Query().Get("m")
			f := r.URL.Query().Get("f")
			if m == "user" && f == "login" {
				atomic.AddInt32(&sawFormLogin, 1)
				return
			}
			if m == "my" && f == "todo" {
				ck := r.Header.Get("Cookie")
				if strings.Contains(ck, "zentaosid=rest-as-sid-999") || r.URL.Query().Get("zentaosid") == "rest-as-sid-999" {
					inner, _ := json.Marshal(map[string]any{
						"todos":   []map[string]any{{"id": 9, "name": "Reused SID", "status": "wait"}},
						"account": "alice",
					})
					_ = json.NewEncoder(w).Encode(map[string]any{"status": "success", "data": string(inner)})
					return
				}
				inner, _ := json.Marshal(map[string]any{"title": "用户登录 - 禅道", "verifyRand": 555})
				_ = json.NewEncoder(w).Encode(map[string]any{"status": "success", "data": string(inner)})
				return
			}
		}
		http.NotFound(w, r)
	}))
	defer srv.Close()

	c, err := NewClient(EndpointConfig{BaseURL: srv.URL, Username: "alice", Password: "pw", Timeout: 5 * time.Second})
	if err != nil {
		t.Fatal(err)
	}
	data, apiErr := c.PageGet(context.Background(), "my", "todo", []QueryParam{{Key: "type", Value: "all"}})
	if apiErr != nil {
		t.Fatalf("expected token reuse PageGet to succeed, got %v", apiErr)
	}
	if !strings.Contains(string(data), "Reused SID") {
		t.Fatalf("unexpected data: %s", data)
	}
	if atomic.LoadInt32(&sawFormLogin) != 0 {
		t.Fatalf("expected REST token reuse to skip form login, got %d login calls", sawFormLogin)
	}
}
