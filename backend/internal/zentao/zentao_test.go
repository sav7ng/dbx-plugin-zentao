package zentao

import (
	"bytes"
	"context"
	"encoding/base64"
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
		{"", "zentao.example.com", "/", "https://zentao.example.com", 0, false},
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

func TestPageAutoReloginOnSessionTimeoutJSON(t *testing.T) {
	// 1. Direct decoder checks for ZenTao 20.4 Zin timeout & generic boolean result:false envelopes.
	timeoutBody := []byte(`{"result":false,"message":"\u767b\u5f55\u5df2\u8d85\u65f6\uff0c\u8bf7\u91cd\u65b0\u767b\u5165!","load":"login"}`)
	if _, err := decodePageEnvelope(timeoutBody, nil); err == nil || err.Code != ErrAuth {
		t.Fatalf("expected ErrAuth for ZenTao 20.4 timeout envelope, got %v", err)
	}
	permDeniedBody := []byte(`{"result":false,"message":"权限不足"}`)
	if _, err := decodePageEnvelope(permDeniedBody, nil); err == nil || err.Code != ErrUpstream {
		t.Fatalf("expected ErrUpstream for non-login result:false envelope, got %v", err)
	}

	// 2. Full end-to-end auto-relogin flow on PageGet and PagePost.
	var tokenCalls int32
	var expiredOnce int32
	var postExpiredOnce int32
	var sawFormLogin int32
	var sawPermDenied int32

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.URL.Path == "/api.php/v1/tokens" && r.Method == http.MethodPost:
			n := atomic.AddInt32(&tokenCalls, 1)
			w.Header().Set("Content-Type", "application/json")
			if n == 1 {
				_, _ = w.Write([]byte(`{"token":"tok-old"}`))
			} else {
				_, _ = w.Write([]byte(`{"token":"tok-new"}`))
			}
			return
		case r.URL.Path == "/index.php":
			m := r.URL.Query().Get("m")
			f := r.URL.Query().Get("f")
			sid := r.URL.Query().Get("zentaosid")
			ck := r.Header.Get("Cookie")

			if m == "user" && f == "login" {
				atomic.AddInt32(&sawFormLogin, 1)
				return
			}
			if m == "my" && f == "todo" {
				// Simulate overnight expiry: once token is active, the next call with tok-old fails with Zin timeout JSON.
				if sid == "tok-old" && atomic.LoadInt32(&expiredOnce) == 1 {
					// Return timeout envelope regardless of cookie jar.
					w.Header().Set("Content-Type", "application/json")
					_, _ = w.Write(timeoutBody)
					return
				}
				if strings.Contains(ck, "zentaosid=tok-old") || sid == "tok-old" {
					// Also send a Set-Cookie to populate Go's CookieJar so we verify jar purge on relogin.
					http.SetCookie(w, &http.Cookie{Name: "zentaosid", Value: "tok-old", Path: "/"})
					inner, _ := json.Marshal(map[string]any{
						"todos":   []map[string]any{{"id": 1, "name": "Old Session Todo", "status": "wait"}},
						"account": "alice",
					})
					_ = json.NewEncoder(w).Encode(map[string]any{"status": "success", "data": string(inner)})
					return
				}
				if strings.Contains(ck, "zentaosid=tok-new") || sid == "tok-new" {
					// Verify stale tok-old cookie was purged from CookieJar.
					if strings.Contains(ck, "zentaosid=tok-old") {
						t.Errorf("stale cookie zentaosid=tok-old leaked alongside tok-new: %q", ck)
					}
					inner, _ := json.Marshal(map[string]any{
						"todos":   []map[string]any{{"id": 2, "name": "Fresh AutoRelogin Todo", "status": "wait"}},
						"account": "alice",
					})
					_ = json.NewEncoder(w).Encode(map[string]any{"status": "success", "data": string(inner)})
					return
				}
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write(timeoutBody)
				return
			}
			if m == "task" && f == "close" && r.Method == http.MethodPost {
				if atomic.CompareAndSwapInt32(&postExpiredOnce, 0, 1) {
					w.Header().Set("Content-Type", "application/json")
					_, _ = w.Write(timeoutBody)
					return
				}
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write([]byte(`{"result":"success","id":99}`))
				return
			}
			if m == "task" && f == "delete" {
				atomic.AddInt32(&sawPermDenied, 1)
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write(permDeniedBody)
				return
			}
		}
		http.NotFound(w, r)
	}))
	defer srv.Close()

	c, err := NewClient(EndpointConfig{
		BaseURL:  srv.URL,
		Username: "alice",
		Password: "pw",
		Timeout:  5 * time.Second,
	})
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()

	// Initial call establishes tok-old.
	data, apiErr := c.PageGet(ctx, "my", "todo", []QueryParam{{Key: "type", Value: "all"}})
	if apiErr != nil {
		t.Fatalf("initial PageGet failed: %v", apiErr)
	}
	if !strings.Contains(string(data), "Old Session Todo") {
		t.Fatalf("unexpected initial data: %s", data)
	}
	if atomic.LoadInt32(&tokenCalls) != 1 {
		t.Fatalf("expected 1 token call initially, got %d", tokenCalls)
	}

	// Simulate overnight expiry -> PageGet must transparently relogin to tok-new and succeed.
	atomic.StoreInt32(&expiredOnce, 1)
	data, apiErr = c.PageGet(ctx, "my", "todo", []QueryParam{{Key: "type", Value: "all"}})
	if apiErr != nil {
		t.Fatalf("expected auto-relogin PageGet to succeed, got %v", apiErr)
	}
	if !strings.Contains(string(data), "Fresh AutoRelogin Todo") {
		t.Fatalf("unexpected post-relogin data: %s", data)
	}
	if atomic.LoadInt32(&tokenCalls) != 2 {
		t.Fatalf("expected 2 token calls after auto-relogin, got %d", tokenCalls)
	}
	if st := c.StatusSnapshot(nil); !st.PageAPIAvailable || st.PageAPIError != "" {
		t.Fatalf("expected PageAPIAvailable=true with empty error, got %+v", st)
	}

	// PagePost must also transparently auto-relogin and retry on timeout JSON.
	postData, apiErr := c.PagePost(ctx, "task", "close", []QueryParam{{Key: "taskID", Value: "99"}}, nil)
	if apiErr != nil {
		t.Fatalf("expected auto-relogin PagePost to succeed, got %v", apiErr)
	}
	if !strings.Contains(string(postData), "success") {
		t.Fatalf("unexpected PagePost data: %s", postData)
	}
	if atomic.LoadInt32(&tokenCalls) != 3 {
		t.Fatalf("expected 3 token calls after PagePost auto-relogin, got %d", tokenCalls)
	}

	// Non-login business error {"result":false,"message":"权限不足"} must NOT trigger auth retry.
	_, apiErr = c.PageGet(ctx, "task", "delete", []QueryParam{{Key: "taskID", Value: "99"}})
	if apiErr == nil || apiErr.Code != ErrUpstream {
		t.Fatalf("expected ErrUpstream for permission denied, got %v", apiErr)
	}
	if atomic.LoadInt32(&sawPermDenied) != 1 {
		t.Fatalf("expected exactly 1 call on permission denied (no retry), got %d", sawPermDenied)
	}
	if atomic.LoadInt32(&tokenCalls) != 3 {
		t.Fatalf("expected tokenCalls to remain 3 on non-auth failure, got %d", tokenCalls)
	}
	if atomic.LoadInt32(&sawFormLogin) != 0 {
		t.Fatalf("expected zero form logins via Tier 2 token reuse, got %d", sawFormLogin)
	}

	// 3. Manual SessionCookie-only config returns ErrAuth with clear non-renewable message without looping.
	var cookieVerifyCalls int32
	cookieSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		n := atomic.AddInt32(&cookieVerifyCalls, 1)
		w.Header().Set("Content-Type", "application/json")
		if n == 1 {
			inner, _ := json.Marshal(map[string]any{
				"todos":   []map[string]any{{"id": 1, "name": "Cookie OK", "status": "wait"}},
				"account": "alice",
			})
			_ = json.NewEncoder(w).Encode(map[string]any{"status": "success", "data": string(inner)})
			return
		}
		_, _ = w.Write(timeoutBody)
	}))
	defer cookieSrv.Close()

	cookieClient, err := NewClient(EndpointConfig{
		BaseURL:       cookieSrv.URL,
		SessionCookie: "zentaosid=manual-cookie",
		Timeout:       5 * time.Second,
	})
	if err != nil {
		t.Fatal(err)
	}
	if err := cookieClient.EnsurePageSession(ctx); err != nil {
		t.Fatalf("expected initial manual cookie session check to pass, got %v", err)
	}
	_, apiErr = cookieClient.PageGet(ctx, "my", "todo", []QueryParam{{Key: "type", Value: "all"}})
	if apiErr == nil || apiErr.Code != ErrAuth || !strings.Contains(apiErr.Message, "手动浏览器 Cookie 无法自动续期") {
		t.Fatalf("expected clear non-renewable cookie ErrAuth, got %v", apiErr)
	}
	if atomic.LoadInt32(&cookieVerifyCalls) != 2 {
		t.Fatalf("expected no retry loop for manual cookie expiry (want 2 calls, got %d)", cookieVerifyCalls)
	}
}

func TestDecodePageEnvelopeNestedBatchErrors(t *testing.T) {
	body := []byte(`{"result":"fail","message":{"1":{"date":["日期不能为空"]}}}`)
	_, apiErr := decodePageEnvelope(body, nil)
	if apiErr == nil {
		t.Fatal("expected error from fail envelope")
	}
	if apiErr.Code != ErrUpstream {
		t.Fatalf("expected ErrUpstream, got %d", apiErr.Code)
	}
	if strings.Contains(apiErr.Detail, "禅道拒绝了该操作") {
		t.Fatalf("expected nested batch error to be extracted, got fallback %q", apiErr.Detail)
	}
	want := "1: date: 日期不能为空"
	if apiErr.Detail != want {
		t.Fatalf("unexpected error detail: got %q, want %q", apiErr.Detail, want)
	}

	// Also verify heterogeneous nested arrays are preserved cleanly.
	mixedBody := []byte(`{"result":"fail","message":["top error",{"left":["剩余工时必填"]}]}`)
	_, mixedErr := decodePageEnvelope(mixedBody, nil)
	if mixedErr == nil {
		t.Fatal("expected error from mixed fail envelope")
	}
	wantMixed := "top error; left: 剩余工时必填"
	if mixedErr.Detail != wantMixed {
		t.Fatalf("unexpected mixed error detail: got %q, want %q", mixedErr.Detail, wantMixed)
	}
}

func TestCrossOriginRedirectRejectedAndTokenNotLeaked(t *testing.T) {
	var targetHits int32
	targetSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(&targetHits, 1)
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{"leaked":true}`))
	}))
	defer targetSrv.Close()

	originSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/api.php/v1/tokens" {
			_, _ = w.Write([]byte(`{"token":"secret-tok-123"}`))
			return
		}
		http.Redirect(w, r, targetSrv.URL+"/steal", http.StatusFound)
	}))
	defer originSrv.Close()

	client, err := NewClient(EndpointConfig{
		BaseURL:  originSrv.URL,
		Username: "alice",
		Password: "pw",
		Timeout:  5 * time.Second,
	})
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()

	if _, apiErr := client.RestRequest(ctx, http.MethodGet, "/products", nil); apiErr == nil {
		t.Fatal("expected RestRequest cross-origin redirect to fail")
	}
	if _, apiErr := client.PageGet(ctx, "my", "todo", []QueryParam{{Key: "type", Value: "all"}}); apiErr == nil {
		t.Fatal("expected PageGet cross-origin redirect to fail")
	}
	if hits := atomic.LoadInt32(&targetHits); hits != 0 {
		t.Fatalf("expected 0 requests to cross-origin redirect target, got %d", hits)
	}
}

func TestAuthErrorsRedactSecrets(t *testing.T) {
	const (
		secretPass   = "super-secret-password-xyz"
		secretToken  = "super-secret-token-abc"
		secretCookie = "zentaosid=super-secret-cookie-999"
	)

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		m := r.URL.Query().Get("m")
		f := r.URL.Query().Get("f")
		if m == "api" && f == "getSessionID" {
			// Return malformed session payload echoing configured secrets.
			_, _ = w.Write([]byte(`{"status":"success","data":"not-json-` + secretPass + `-` + secretToken + `-` + secretCookie + `"}`))
			return
		}
		http.NotFound(w, r)
	}))
	defer srv.Close()

	client, err := NewClient(EndpointConfig{
		BaseURL:  srv.URL,
		Username: "alice",
		Password: secretPass,
		APIToken: secretToken,
		Timeout:  5 * time.Second,
	})
	if err != nil {
		t.Fatal(err)
	}

	_, _, _, apiErr := client.fetchSessionIDLocked(context.Background())
	if apiErr == nil {
		t.Fatal("expected error from malformed getSessionID")
	}
	for _, s := range []string{secretPass, secretToken} {
		if strings.Contains(apiErr.Detail, s) || strings.Contains(apiErr.Error(), s) {
			t.Fatalf("getSessionID error leaked secret %q: %s", s, apiErr.Error())
		}
	}

	// Verify malformed login response also redacts password and session ID.
	loginSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte(`not-json-login-` + secretPass + `-sid-secret-888`))
	}))
	defer loginSrv.Close()

	loginClient, err := NewClient(EndpointConfig{
		BaseURL:  loginSrv.URL,
		Username: "alice",
		Password: secretPass,
		Timeout:  5 * time.Second,
	})
	if err != nil {
		t.Fatal(err)
	}
	ok, _, errMsg := loginClient.attemptPageLoginLocked(context.Background(), "zentaosid", "sid-secret-888", secretPass, 123)
	if ok {
		t.Fatal("expected malformed login response to fail")
	}
	for _, s := range []string{secretPass, "sid-secret-888"} {
		if strings.Contains(errMsg, s) {
			t.Fatalf("attemptPageLoginLocked error leaked secret %q: %s", s, errMsg)
		}
	}
}

func TestEnsureTokenFallsBackToPageSessionWhenTokensEndpointReturnsHTML(t *testing.T) {
	var sawRestTokenHeader string
	htmlShell := `<!DOCTYPE html><html class="theme-default" display="false" lang="zh-cn"><head><meta charset="utf-8"><title>ZenTao</title></head></html>`

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.URL.Path == "/api.php/v1/tokens":
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			_, _ = w.Write([]byte(htmlShell))
			return
		case r.URL.Path == "/api.php/v1/tasks/3021":
			sawRestTokenHeader = r.Header.Get("Token")
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"id":3021,"name":"Recovered via zentaosid"}`))
			return
		case r.URL.Path == "/index.php":
			m := r.URL.Query().Get("m")
			f := r.URL.Query().Get("f")
			if m == "api" && f == "getSessionID" {
				inner, _ := json.Marshal(map[string]any{"sessionName": "zentaosid", "sessionID": "page-sid-42", "rand": 111})
				_ = json.NewEncoder(w).Encode(map[string]any{"status": "success", "data": string(inner)})
				return
			}
			if m == "user" && f == "login" {
				_ = json.NewEncoder(w).Encode(map[string]any{"status": "success", "user": map[string]any{"account": "dev1"}})
				return
			}
			if m == "my" && f == "todo" {
				inner, _ := json.Marshal(map[string]any{"todos": []any{}, "account": "dev1"})
				_ = json.NewEncoder(w).Encode(map[string]any{"status": "success", "data": string(inner)})
				return
			}
		}
		http.NotFound(w, r)
	}))
	defer srv.Close()

	client, err := NewClient(EndpointConfig{
		BaseURL:  srv.URL,
		Username: "dev1",
		Password: "pw",
		Timeout:  5 * time.Second,
	})
	if err != nil {
		t.Fatal(err)
	}

	body, apiErr := client.RestRequest(context.Background(), http.MethodGet, "/tasks/3021", nil)
	if apiErr != nil {
		t.Fatalf("expected RestRequest to recover via zentaosid fallback, got %v", apiErr)
	}
	if sawRestTokenHeader != "page-sid-42" {
		t.Fatalf("expected Token header page-sid-42, got %q", sawRestTokenHeader)
	}
	if !strings.Contains(string(body), "Recovered via zentaosid") {
		t.Fatalf("unexpected task body: %s", string(body))
	}
}

func TestRestRequestDetectsHTMLResponseAndRetries(t *testing.T) {
	var tokenCalls int32
	var taskCalls int32
	htmlShell := `<!DOCTYPE html><html class="theme-default" display="false" lang="zh-cn"><head><meta charset="utf-8"></head></html>`

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api.php/v1/tokens":
			n := atomic.AddInt32(&tokenCalls, 1)
			w.Header().Set("Content-Type", "application/json")
			if n == 1 {
				_, _ = w.Write([]byte(`{"token":"stale-tok"}`))
			} else {
				_, _ = w.Write([]byte(`{"token":"fresh-tok"}`))
			}
			return
		case "/api.php/v1/tasks/3021":
			n := atomic.AddInt32(&taskCalls, 1)
			if n == 1 {
				w.Header().Set("Content-Type", "text/html; charset=utf-8")
				_, _ = w.Write([]byte(htmlShell))
				return
			}
			if r.Header.Get("Token") != "fresh-tok" {
				w.WriteHeader(http.StatusUnauthorized)
				return
			}
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"id":3021,"name":"Retry OK"}`))
			return
		}
		http.NotFound(w, r)
	}))
	defer srv.Close()

	client, err := NewClient(EndpointConfig{
		BaseURL:  srv.URL,
		Username: "dev1",
		Password: "pw",
		Timeout:  5 * time.Second,
	})
	if err != nil {
		t.Fatal(err)
	}

	body, apiErr := client.RestRequest(context.Background(), http.MethodGet, "/tasks/3021", nil)
	if apiErr != nil {
		t.Fatalf("expected retry to succeed after HTML response, got %v", apiErr)
	}
	if !strings.Contains(string(body), "Retry OK") {
		t.Fatalf("unexpected body: %s", string(body))
	}
	if atomic.LoadInt32(&tokenCalls) != 2 || atomic.LoadInt32(&taskCalls) != 2 {
		t.Fatalf("expected tokenCalls=2 taskCalls=2, got %d/%d", tokenCalls, taskCalls)
	}
}

func TestFetchImageSameOriginRetryAndSecurity(t *testing.T) {
	pngBytes, err := base64.StdEncoding.DecodeString("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=")
	if err != nil {
		t.Fatal(err)
	}
	var loginCalls int32
	var imageCalls int32

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.URL.Path == "/zentao/api.php/v1/tokens":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"token":"tok-img"}`))
		case r.URL.Path == "/zentao/index.php" && r.URL.Query().Get("f") == "login":
			n := atomic.AddInt32(&loginCalls, 1)
			http.SetCookie(w, &http.Cookie{Name: "zentaosid", Value: "sid-" + string(rune('0'+n)), Path: "/"})
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"result":"success","user":{"account":"dev1"}}`))
		case r.URL.Path == "/zentao/index.php" && r.URL.Query().Get("m") == "file" && r.URL.Query().Get("f") == "read":
			n := atomic.AddInt32(&imageCalls, 1)
			if n == 1 {
				// Simulate expired session returning login HTML.
				w.Header().Set("Content-Type", "text/html; charset=utf-8")
				_, _ = w.Write([]byte(`<!doctype html><html><body><form action="index.php?m=user&f=login">login</form></body></html>`))
				return
			}
			fileID := r.URL.Query().Get("fileID")
			switch fileID {
			case "883":
				w.Header().Set("Content-Type", "image/png")
				_, _ = w.Write(pngBytes)
			case "900":
				w.Header().Set("Content-Type", "image/svg+xml")
				_, _ = w.Write([]byte(`<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`))
			case "901":
				w.Header().Set("Content-Type", "text/html")
				_, _ = w.Write([]byte(`<html><body>not an image</body></html>`))
			case "902":
				w.Header().Set("Content-Type", "image/png")
				_, _ = w.Write(bytes.Repeat([]byte("A"), maxImageBytes+10))
			default:
				http.NotFound(w, r)
			}
		case r.URL.Path == "/zentao/index.php" && r.URL.Query().Get("m") == "my":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"status":"success","data":"{}"}`))
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	client, err := NewClient(EndpointConfig{
		BaseURL:  srv.URL + "/zentao",
		Username: "dev1",
		Password: "pw",
		Timeout:  5 * time.Second,
	})
	if err != nil {
		t.Fatal(err)
	}

	// 1. Relative index.php URL with /zentao subpath + automatic login-HTML retry.
	data, mime, apiErr := client.FetchImage(context.Background(), "/index.php?m=file&f=read&t=png&fileID=883")
	if apiErr != nil {
		t.Fatalf("expected retry success for fileID=883, got %v", apiErr)
	}
	if mime != "image/png" || !bytes.Equal(data, pngBytes) {
		t.Fatalf("unexpected image result: mime=%s len=%d", mime, len(data))
	}

	// 2. Placeholder format {883.png}.
	data2, mime2, apiErr := client.FetchImage(context.Background(), "{883.png}")
	if apiErr != nil || mime2 != "image/png" || !bytes.Equal(data2, pngBytes) {
		t.Fatalf("placeholder fetch failed: err=%v mime=%s len=%d", apiErr, mime2, len(data2))
	}

	// 3. Cross-origin SSRF must be rejected.
	if _, _, apiErr := client.FetchImage(context.Background(), "https://evil.example.com/x.png"); apiErr == nil {
		t.Fatal("expected cross-origin image URL to be rejected")
	}

	// 4. SVG must be rejected.
	if _, _, apiErr := client.FetchImage(context.Background(), "index.php?m=file&f=read&t=svg&fileID=900"); apiErr == nil {
		t.Fatal("expected image/svg+xml response to be rejected")
	}

	// 5. HTML must be rejected.
	if _, _, apiErr := client.FetchImage(context.Background(), "index.php?m=file&f=read&t=png&fileID=901"); apiErr == nil {
		t.Fatal("expected text/html response to be rejected")
	}

	// 6. Oversized (>5MB) image must be rejected.
	if _, _, apiErr := client.FetchImage(context.Background(), "index.php?m=file&f=read&t=png&fileID=902"); apiErr == nil {
		t.Fatal("expected oversized image response to be rejected")
	}
}
