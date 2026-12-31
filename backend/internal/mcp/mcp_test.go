package mcp

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/sav7ng/dbx-plugin-zentao/backend/internal/service"
	"github.com/sav7ng/dbx-plugin-zentao/backend/internal/zentao"
)

func TestManifestMCPParityAndSchema(t *testing.T) {
	manifestPath := filepath.Join("..", "..", "..", "manifest.json")
	raw, err := os.ReadFile(manifestPath)
	if err != nil {
		t.Fatalf("read manifest.json: %v", err)
	}

	var manifest struct {
		Contributions []struct {
			Type          string `json:"type"`
			ExternalTools bool   `json:"external_tools"`
			AITools       bool   `json:"ai_tools"`
			Toolsets      []struct {
				ID string `json:"id"`
			} `json:"toolsets"`
			Tools map[string]struct {
				Toolset string `json:"toolset"`
				Access  string `json:"access"`
			} `json:"tools"`
		} `json:"contributions"`
	}
	if err := json.Unmarshal(raw, &manifest); err != nil {
		t.Fatalf("parse manifest.json: %v", err)
	}

	var mcpToolsManifest map[string]struct {
		Toolset string `json:"toolset"`
		Access  string `json:"access"`
	}
	foundMCP := false
	for _, c := range manifest.Contributions {
		if c.Type == "mcp" {
			foundMCP = true
			if !c.ExternalTools || !c.AITools {
				t.Fatalf("expected external_tools and ai_tools to be true")
			}
			if len(c.Toolsets) != 6 {
				t.Fatalf("expected 6 toolsets, got %d", len(c.Toolsets))
			}
			mcpToolsManifest = c.Tools
		}
	}
	if !foundMCP {
		t.Fatalf("manifest.json missing mcp contribution")
	}

	tools := Tools()
	if len(tools) != 40 {
		t.Fatalf("expected 40 MCP tools, got %d", len(tools))
	}
	if len(mcpToolsManifest) != len(tools) {
		t.Fatalf("manifest tools count (%d) != Go Tools() count (%d)", len(mcpToolsManifest), len(tools))
	}

	validProp := regexp.MustCompile(`^[a-zA-Z0-9_]+$`)
	seen := map[string]bool{}
	for _, tool := range tools {
		if seen[tool.Name] {
			t.Fatalf("duplicate tool name: %s", tool.Name)
		}
		seen[tool.Name] = true

		decl, ok := mcpToolsManifest[tool.Name]
		if !ok {
			t.Fatalf("tool %s missing from manifest.json", tool.Name)
		}

		readOnly, _ := tool.Annotations["readOnlyHint"].(bool)
		destructive, _ := tool.Annotations["destructiveHint"].(bool)
		switch decl.Access {
		case "read":
			if !readOnly {
				t.Errorf("read tool %s must set readOnlyHint: true", tool.Name)
			}
			if destructive {
				t.Errorf("read tool %s must not set destructiveHint", tool.Name)
			}
		case "write":
			if readOnly {
				t.Errorf("write tool %s must not set readOnlyHint: true", tool.Name)
			}
		case "full":
			if readOnly {
				t.Errorf("full tool %s must not set readOnlyHint: true", tool.Name)
			}
			if !destructive {
				t.Errorf("full tool %s must set destructiveHint: true", tool.Name)
			}
		default:
			t.Errorf("invalid access level %q on %s", decl.Access, tool.Name)
		}

		props, _ := tool.InputSchema["properties"].(map[string]any)
		for key := range props {
			if !validProp.MatchString(key) {
				t.Errorf("tool %s has non-portable property key %q", tool.Name, key)
			}
			lower := strings.ToLower(key)
			if lower == "connectionid" || lower == "password" || lower == "api_token" || lower == "session_cookie" {
				t.Errorf("tool %s must not declare credential/connection field %q", tool.Name, key)
			}
		}
	}
}

func TestMCPCallWorkhourAndBugConfirm(t *testing.T) {
	var sawRecordWorkhour bool
	var sawBugConfirm bool

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api.php/v1/tokens":
			_, _ = w.Write([]byte(`{"token":"tok"}`))
		case "/api.php/v1/user":
			_, _ = w.Write([]byte(`{"profile":{"id":1,"account":"dev","realname":"Dev"}}`))
		case "/index.php":
			m := r.URL.Query().Get("m")
			f := r.URL.Query().Get("f")
			if m == "api" && f == "getSessionID" {
				inner, _ := json.Marshal(map[string]any{"sessionName": "zentaosid", "sessionID": "s1", "rand": 1})
				_ = json.NewEncoder(w).Encode(map[string]any{"status": "success", "data": string(inner)})
				return
			}
			if m == "my" && f == "todo" {
				inner, _ := json.Marshal(map[string]any{"todos": []any{}, "account": "dev"})
				_ = json.NewEncoder(w).Encode(map[string]any{"status": "success", "data": string(inner)})
				return
			}
			if m == "user" && f == "login" {
				_ = json.NewEncoder(w).Encode(map[string]any{"status": "success"})
				return
			}
			if m == "task" && f == "recordWorkhour" {
				sawRecordWorkhour = true
				_ = r.ParseForm()
				if r.FormValue("date[1]") != "2026-12-29" {
					t.Errorf("unexpected date[1]: %q", r.FormValue("date[1]"))
				}
				if r.FormValue("dates[1]") != "" {
					t.Errorf("unexpected dates[1] should be empty, got %q", r.FormValue("dates[1]"))
				}
				if r.FormValue("consumed[1]") != "2.5" {
					t.Errorf("unexpected consumed[1]: %q", r.FormValue("consumed[1]"))
				}
				if r.FormValue("left[1]") != "1" {
					t.Errorf("unexpected left[1]: %q", r.FormValue("left[1]"))
				}
				if r.FormValue("work[1]") != "API refactor" {
					t.Errorf("unexpected work[1]: %q", r.FormValue("work[1]"))
				}
				_ = json.NewEncoder(w).Encode(map[string]any{"result": "success"})
				return
			}
			if m == "bug" && f == "confirm" {
				sawBugConfirm = true
				_ = json.NewEncoder(w).Encode(map[string]any{"result": "success"})
				return
			}
		}
	}))
	defer srv.Close()

	client, err := zentao.NewClient(zentao.EndpointConfig{
		BaseURL:  srv.URL,
		Username: "dev",
		Password: "pw",
		Timeout:  5 * time.Second,
	})
	if err != nil {
		t.Fatal(err)
	}
	svc := service.New(client)
	ctx := context.Background()

	res := Call(ctx, svc, "record_task_workhour", map[string]any{"taskId": 10, "date": "2026-12-29", "consumed": 2.5, "left": 1.0, "work": "API refactor"})
	if isErr, _ := res["isError"].(bool); isErr {
		t.Fatalf("record_task_workhour failed: %+v", res)
	}
	res2 := Call(ctx, svc, "transition_bug", map[string]any{"id": 20, "action": "confirm", "assignedTo": "dev"})
	if isErr, _ := res2["isError"].(bool); isErr {
		t.Fatalf("transition_bug confirm failed: %+v", res2)
	}

	if !sawRecordWorkhour || !sawBugConfirm {
		t.Fatalf("expected recordWorkhour=%v confirm=%v", sawRecordWorkhour, sawBugConfirm)
	}
}

func TestMCPWorkReportAndUnreadCount(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api.php/v1/tokens":
			_, _ = w.Write([]byte(`{"token":"tok"}`))
		case "/api.php/v1/user":
			_, _ = w.Write([]byte(`{"profile":{"id":1,"account":"dev","realname":"Dev"}}`))
		case "/index.php":
			m := r.URL.Query().Get("m")
			f := r.URL.Query().Get("f")
			if m == "my" && f == "todo" {
				inner, _ := json.Marshal(map[string]any{"todos": []any{}, "account": "dev"})
				_ = json.NewEncoder(w).Encode(map[string]any{"status": "success", "data": string(inner)})
				return
			}
			if m == "message" && f == "ajaxGetMessage" {
				_, _ = w.Write([]byte(`{"newCount":7,"showCount":1}`))
				return
			}
			if m == "my" && f == "dynamic" {
				inner, _ := json.Marshal(map[string]any{
					"type":     "thisWeek",
					"recTotal": 2,
					"users":    map[string]string{"dev": "Dev"},
					"dateGroups": map[string]any{
						"2026-12-28": []map[string]any{
							{"id": 10, "objectType": "task", "objectID": 101, "actor": "dev", "action": "finished", "actionLabel": "完成了", "objectLabel": "任务", "objectName": "Build report tool", "time": "17:00", "originalDate": "2026-12-28 17:00:00"},
							{"id": 9, "objectType": "user", "objectID": 1, "actor": "dev", "action": "login", "actionLabel": "登录系统", "time": "09:00", "originalDate": "2026-12-28 09:00:00"},
						},
					},
				})
				_ = json.NewEncoder(w).Encode(map[string]any{"status": "success", "data": string(inner)})
				return
			}
			if m == "my" && f == "work" {
				inner, _ := json.Marshal(map[string]any{
					"tasks": []map[string]any{
						{"id": 101, "name": "Build report tool", "status": "done", "consumed": 3.5},
						{"id": 102, "name": "Polish MCP docs", "status": "doing", "consumed": 1},
					},
					"todoCount": map[string]int{"task": 2},
				})
				_ = json.NewEncoder(w).Encode(map[string]any{"status": "success", "data": string(inner)})
				return
			}
		}
	}))
	defer srv.Close()

	client, err := zentao.NewClient(zentao.EndpointConfig{
		BaseURL:  srv.URL,
		Username: "dev",
		Password: "pw",
		Timeout:  5 * time.Second,
	})
	if err != nil {
		t.Fatal(err)
	}
	svc := service.New(client)
	ctx := context.Background()

	unreadRes := Call(ctx, svc, "get_unread_message_count", nil)
	if isErr, _ := unreadRes["isError"].(bool); isErr {
		t.Fatalf("get_unread_message_count failed: %+v", unreadRes)
	}
	unreadText := unreadRes["content"].([]any)[0].(map[string]any)["text"].(string)
	if !strings.Contains(unreadText, `"unreadCount": 7`) {
		t.Fatalf("unexpected unread count output: %s", unreadText)
	}

	reportRes := Call(ctx, svc, "generate_work_report", map[string]any{
		"period":            "thisWeek",
		"format":            "markdown",
		"includeInProgress": true,
		"includeLinks":      true,
	})
	if isErr, _ := reportRes["isError"].(bool); isErr {
		t.Fatalf("generate_work_report failed: %+v", reportRes)
	}
	reportText := reportRes["content"].([]any)[0].(map[string]any)["text"].(string)
	var parsed zentao.WorkReportResult
	if err := json.Unmarshal([]byte(reportText), &parsed); err != nil {
		t.Fatalf("unmarshal work report result: %v\n%s", err, reportText)
	}
	if !strings.Contains(parsed.RenderedText, "Build report tool") ||
		!strings.Contains(parsed.RenderedText, "Polish MCP docs") ||
		parsed.Stats.TotalConsumedHours != 3.5 ||
		!strings.Contains(parsed.RenderedText, "/index.php?m=task&f=view&taskID=101") ||
		strings.Contains(parsed.RenderedText, "登录系统") {
		t.Fatalf("unexpected work report output: %s", reportText)
	}
}

func TestMCPUpdateTaskExtendedFields(t *testing.T) {
	var capturedForm string
	var gotLeft, gotStatus, gotKeywords, gotDesc, gotComment string
	var gotMailto []string

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api.php/v1/tokens":
			_, _ = w.Write([]byte(`{"token":"tok"}`))
		case "/api.php/v1/user":
			_, _ = w.Write([]byte(`{"profile":{"id":1,"account":"dev","realname":"Dev"}}`))
		case "/index.php":
			m := r.URL.Query().Get("m")
			f := r.URL.Query().Get("f")
			if m == "api" && f == "getSessionID" {
				inner, _ := json.Marshal(map[string]any{"sessionName": "zentaosid", "sessionID": "s1", "rand": 1})
				_ = json.NewEncoder(w).Encode(map[string]any{"status": "success", "data": string(inner)})
				return
			}
			if m == "my" && f == "todo" {
				inner, _ := json.Marshal(map[string]any{"todos": []any{}, "account": "dev"})
				_ = json.NewEncoder(w).Encode(map[string]any{"status": "success", "data": string(inner)})
				return
			}
			if m == "user" && f == "login" {
				_ = json.NewEncoder(w).Encode(map[string]any{"status": "success"})
				return
			}
			if m == "task" && f == "edit" && r.Method == http.MethodGet {
				inner, _ := json.Marshal(map[string]any{
					"task": map[string]any{
						"id":        88,
						"execution": 12,
						"name":      "Task 88",
						"type":      "devel",
						"status":    "doing",
						"pri":       2,
						"estimate":  4,
						"consumed":  2,
						"left":      2,
						"desc":      "<p>old</p>",
					},
				})
				_ = json.NewEncoder(w).Encode(map[string]any{"status": "success", "data": string(inner)})
				return
			}
			if m == "task" && f == "edit" && r.Method == http.MethodPost {
				_ = r.ParseForm()
				capturedForm = r.PostForm.Encode()
				gotLeft = r.FormValue("left")
				gotStatus = r.FormValue("status")
				gotKeywords = r.FormValue("keywords")
				gotDesc = r.FormValue("desc")
				gotComment = r.FormValue("comment")
				gotMailto = r.PostForm["mailto[]"]
				_ = json.NewEncoder(w).Encode(map[string]any{"result": "success"})
				return
			}
		}
	}))
	defer srv.Close()

	client, err := zentao.NewClient(zentao.EndpointConfig{
		BaseURL:  srv.URL,
		Username: "dev",
		Password: "pw",
		Timeout:  5 * time.Second,
	})
	if err != nil {
		t.Fatal(err)
	}
	svc := service.New(client)
	res := Call(context.Background(), svc, "update_task", map[string]any{
		"id":       88,
		"desc":     "<p>new desc</p>",
		"status":   "done",
		"left":     float64(0),
		"keywords": "mcp,edit",
		"mailto":   []any{"alice", "bob"},
		"comment":  "updated via mcp",
	})
	if isErr, _ := res["isError"].(bool); isErr {
		t.Fatalf("update_task MCP call failed: %+v", res)
	}
	if gotLeft != "0" || gotStatus != "done" || gotKeywords != "mcp,edit" || gotDesc != "<p>new desc</p>" || gotComment != "updated via mcp" {
		t.Fatalf("unexpected task/edit form values: %s", capturedForm)
	}
	if len(gotMailto) != 2 || gotMailto[0] != "alice" || gotMailto[1] != "bob" {
		t.Fatalf("unexpected mailto[]: %+v", gotMailto)
	}
}
