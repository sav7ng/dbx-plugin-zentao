package mcp

// ToolSpec defines one DBX MCP tool declaration returned by mcp/tools.
// Only genuinely read-only tools set readOnlyHint: true; full (delete) tools
// set destructiveHint: true.
type ToolSpec struct {
	Name        string         `json:"name"`
	Description string         `json:"description"`
	InputSchema map[string]any `json:"inputSchema"`
	Annotations map[string]any `json:"annotations,omitempty"`
}

func readAnno() map[string]any {
	return map[string]any{"readOnlyHint": true}
}

func deleteAnno() map[string]any {
	return map[string]any{"destructiveHint": true}
}

func objSchema(props map[string]any, required ...string) map[string]any {
	if props == nil {
		props = map[string]any{}
	}
	schema := map[string]any{
		"type":       "object",
		"properties": props,
	}
	if len(required) > 0 {
		schema["required"] = required
	}
	return schema
}

func strProp(desc string) map[string]any {
	return map[string]any{"type": "string", "description": desc}
}

func enumProp(desc string, values ...string) map[string]any {
	return map[string]any{"type": "string", "description": desc, "enum": values}
}

func intProp(desc string) map[string]any {
	return map[string]any{"type": "integer", "description": desc}
}

func numProp(desc string) map[string]any {
	return map[string]any{"type": "number", "description": desc}
}

func boolProp(desc string) map[string]any {
	return map[string]any{"type": "boolean", "description": desc}
}

func strArrProp(desc string) map[string]any {
	return map[string]any{
		"type":        "array",
		"description": desc,
		"items":       map[string]any{"type": "string"},
	}
}

// Tools returns all 40 ZenTao MCP tools across 6 toolsets (my, products,
// projects, tasks, bugs, users). Keep strictly in sync with manifest.json.
func Tools() []ToolSpec {
	return []ToolSpec{
		// --- my (14) ---
		{
			Name:        "my_profile",
			Description: "Get the current authenticated ZenTao user profile and visible product/project/execution scope.",
			InputSchema: objSchema(nil),
			Annotations: readAnno(),
		},
		{
			Name:        "my_dashboard",
			Description: "Get the current user's My Dashboard summary: todo counts, todos, and assigned tasks, bugs, and stories.",
			InputSchema: objSchema(nil),
			Annotations: readAnno(),
		},
		{
			Name:        "my_assigned_items",
			Description: "List tasks, bugs, or stories assigned to the current ZenTao user, with optional status and keyword filters.",
			InputSchema: objSchema(map[string]any{
				"kind":    enumProp("Item type assigned to me.", "task", "bug", "story"),
				"status":  strProp("Optional status filter (e.g. wait, doing, done, closed, active, resolved)."),
				"keyword": strProp("Optional search keyword matching ID, title, or description."),
				"limit":   intProp("Maximum number of items to return (default 50, max 200)."),
			}, "kind"),
			Annotations: readAnno(),
		},
		{
			Name:        "my_dynamics",
			Description: "List the current user's ZenTao activity dynamics grouped by date (useful for daily/weekly standup summaries).",
			InputSchema: objSchema(map[string]any{
				"type":      enumProp("Time window filter.", "all", "today", "yesterday", "thisWeek", "lastWeek", "thisMonth", "lastMonth"),
				"hideLogin": boolProp("When true, exclude login/logout events."),
				"keyword":   strProp("Optional search keyword matching actor, action, object name, comment, or ID."),
			}),
			Annotations: readAnno(),
		},
		{
			Name:        "generate_work_report",
			Description: "Generate a structured and ready-to-paste ZenTao work report (daily, yesterday, weekly, last week, monthly, or last month) with deduplicated categories, consumed hours, stats, and optional in-progress next steps.",
			InputSchema: objSchema(map[string]any{
				"period":            enumProp("Report time window (default today).", "today", "yesterday", "thisWeek", "lastWeek", "thisMonth", "lastMonth"),
				"mode":              enumProp("Aggregation mode: grouped summary (default) or chronological daily breakdown.", "grouped", "daily"),
				"format":            enumProp("Rendered text format: markdown (default) or plain text.", "markdown", "plain"),
				"includeId":         boolProp("Include ZenTao object IDs like [#123] (default true)."),
				"includeHours":      boolProp("Include consumed hours when available (default true)."),
				"includeStats":      boolProp("Include summary statistics line (default true)."),
				"includeInProgress": boolProp("Include current doing/wait tasks as next-step plan (default false)."),
				"includeComments":   boolProp("Include compact action comments (default false)."),
				"includeLinks":      boolProp("Attach each item's original ZenTao URL (default false)."),
				"locale":            enumProp("Output language (default zh-CN).", "zh-CN", "en"),
			}),
			Annotations: readAnno(),
		},
		{
			Name:        "list_todos",
			Description: "List the current user's ZenTao todos with optional type and status filters.",
			InputSchema: objSchema(map[string]any{
				"type":   enumProp("Todo date bucket filter.", "all", "today", "yesterday", "thisweek", "lastweek", "thismonth", "undone", "cycle"),
				"status": enumProp("Todo status filter.", "all", "wait", "doing", "done", "closed"),
				"page":   intProp("Page number starting from 1."),
				"limit":  intProp("Items per page (default 50, max 200)."),
			}),
			Annotations: readAnno(),
		},
		{
			Name:        "create_todo",
			Description: "Create a new personal todo item in ZenTao.",
			InputSchema: objSchema(map[string]any{
				"name":    strProp("Todo title (required)."),
				"date":    strProp("Date in YYYY-MM-DD format."),
				"type":    enumProp("Todo type.", "custom", "bug", "task", "story"),
				"pri":     intProp("Priority from 1 (highest) to 4 (lowest)."),
				"begin":   strProp("Start time code such as 0900."),
				"end":     strProp("End time code such as 1000."),
				"desc":    strProp("Todo description."),
				"private": boolProp("Mark todo as private."),
			}, "name"),
		},
		{
			Name:        "update_todo",
			Description: "Update fields of an existing ZenTao todo item.",
			InputSchema: objSchema(map[string]any{
				"id":      intProp("Todo ID (required)."),
				"name":    strProp("Updated todo title."),
				"date":    strProp("Updated date in YYYY-MM-DD format."),
				"type":    enumProp("Todo type.", "custom", "bug", "task", "story"),
				"pri":     intProp("Priority from 1 to 4."),
				"begin":   strProp("Start time code."),
				"end":     strProp("End time code."),
				"desc":    strProp("Updated description."),
				"private": boolProp("Mark todo as private."),
			}, "id"),
		},
		{
			Name:        "transition_todo",
			Description: "Transition a ZenTao todo status: start, finish, close, activate, or assign.",
			InputSchema: objSchema(map[string]any{
				"id":         intProp("Todo ID (required)."),
				"action":     enumProp("Transition action.", "start", "finish", "close", "activate", "assign"),
				"assignedTo": strProp("Target user account (required when action=assign)."),
				"date":       strProp("Optional target date YYYY-MM-DD."),
			}, "id", "action"),
		},
		{
			Name:        "delete_todo",
			Description: "Permanently delete a ZenTao todo item. Destructive action.",
			InputSchema: objSchema(map[string]any{
				"id": intProp("Todo ID to delete."),
			}, "id"),
			Annotations: deleteAnno(),
		},
		{
			Name:        "get_unread_message_count",
			Description: "Lightweight poll returning only the current ZenTao unread notification message count (ajaxGetMessage).",
			InputSchema: objSchema(nil),
			Annotations: readAnno(),
		},
		{
			Name:        "list_messages",
			Description: "List ZenTao notification messages (unread or all), grouped by date with parsed object references.",
			InputSchema: objSchema(map[string]any{
				"tab":        enumProp("Message tab to fetch.", "unread", "all"),
				"objectType": enumProp("Optional object type filter.", "all", "story", "task", "bug", "todo"),
				"keyword":    strProp("Optional keyword matching message content, subject, sender, or object ID."),
				"limit":      intProp("Maximum number of messages to return (default 200, max 500)."),
			}),
			Annotations: readAnno(),
		},
		{
			Name:        "mark_messages_read",
			Description: "Mark one ZenTao message or all messages as read, or mark one message as unread.",
			InputSchema: objSchema(map[string]any{
				"action":    enumProp("Mark action (default read).", "read", "unread"),
				"messageId": intProp("Target message ID (required for single message or unread)."),
				"all":       boolProp("When true with action=read, mark all messages as read."),
			}),
		},
		{
			Name:        "delete_messages",
			Description: "Delete one ZenTao notification message, all read messages, or all messages. Destructive action.",
			InputSchema: objSchema(map[string]any{
				"scope":     enumProp("Deletion scope.", "single", "allread", "all"),
				"messageId": intProp("Target message ID (required when scope=single)."),
			}, "scope"),
			Annotations: deleteAnno(),
		},

		// --- products (8) ---
		{
			Name:        "list_products",
			Description: "List accessible ZenTao products.",
			InputSchema: objSchema(nil),
			Annotations: readAnno(),
		},
		{
			Name:        "list_product_plans",
			Description: "List plans for a ZenTao product.",
			InputSchema: objSchema(map[string]any{
				"productId": intProp("Product ID (required)."),
			}, "productId"),
			Annotations: readAnno(),
		},
		{
			Name:        "list_stories",
			Description: "List stories under a product, project, or execution with optional client-side filtering.",
			InputSchema: objSchema(map[string]any{
				"productId":   intProp("Product ID."),
				"projectId":   intProp("Project ID."),
				"executionId": intProp("Execution ID."),
				"status":      enumProp("Story status filter.", "all", "draft", "active", "closed", "changed", "reviewing"),
				"stage":       strProp("Story stage filter (e.g. wait, planned, developing, testing, released)."),
				"assignedTo":  strProp("Filter by assignee account."),
				"keyword":     strProp("Search keyword matching ID, title, spec, or keywords."),
				"page":        intProp("Page number starting from 1."),
				"limit":       intProp("Items per page (default 50, max 200)."),
			}),
			Annotations: readAnno(),
		},
		{
			Name:        "get_story",
			Description: "Get full details of one ZenTao story including spec, verify criteria, and action history when available.",
			InputSchema: objSchema(map[string]any{
				"id": intProp("Story ID (required)."),
			}, "id"),
			Annotations: readAnno(),
		},
		{
			Name:        "create_story",
			Description: "Create a new story under a ZenTao product.",
			InputSchema: objSchema(map[string]any{
				"product":    intProp("Product ID (required)."),
				"title":      strProp("Story title (required)."),
				"spec":       strProp("Story description/specification."),
				"verify":     strProp("Acceptance criteria."),
				"pri":        intProp("Priority from 1 (highest) to 4 (lowest)."),
				"category":   enumProp("Story category.", "feature", "interface", "performance", "safe", "experience", "improve", "other"),
				"source":     strProp("Source type (e.g. customer, user, po, market)."),
				"sourceNote": strProp("Source note."),
				"estimate":   numProp("Estimated hours/points."),
				"keywords":   strProp("Comma-separated keywords."),
			}, "product", "title"),
		},
		{
			Name:        "update_story",
			Description: "Update a story's content (title/spec/verify via change API) and/or metadata (pri, category, estimate, keywords, source).",
			InputSchema: objSchema(map[string]any{
				"id":         intProp("Story ID (required)."),
				"title":      strProp("New story title."),
				"spec":       strProp("New story description."),
				"verify":     strProp("New acceptance criteria."),
				"module":     intProp("Module ID."),
				"pri":        intProp("Priority from 1 to 4."),
				"category":   enumProp("Story category.", "feature", "interface", "performance", "safe", "experience", "improve", "other"),
				"source":     strProp("Source type."),
				"sourceNote": strProp("Source note."),
				"estimate":   numProp("Estimated hours/points."),
				"keywords":   strProp("Keywords."),
			}, "id"),
		},
		{
			Name:        "transition_story",
			Description: "Transition a ZenTao story: review, assign, close, activate, or add a comment.",
			InputSchema: objSchema(map[string]any{
				"id":           intProp("Story ID (required)."),
				"action":       enumProp("Transition action.", "review", "assign", "close", "activate", "comment"),
				"result":       enumProp("Review result when action=review.", "pass", "revert", "clarify", "reject"),
				"assignedTo":   strProp("Target user account (required for assign)."),
				"closedReason": enumProp("Reason when closing.", "done", "subdivided", "duplicate", "postponed", "willnotdo", "cancel", "bydesign"),
				"comment":      strProp("Comment text."),
			}, "id", "action"),
		},
		{
			Name:        "delete_story",
			Description: "Permanently delete a ZenTao story. Destructive action.",
			InputSchema: objSchema(map[string]any{
				"id": intProp("Story ID to delete."),
			}, "id"),
			Annotations: deleteAnno(),
		},

		// --- projects (3) ---
		{
			Name:        "list_projects",
			Description: "List accessible ZenTao projects.",
			InputSchema: objSchema(map[string]any{
				"page":  intProp("Page number starting from 1."),
				"limit": intProp("Items per page (default 100, max 200)."),
			}),
			Annotations: readAnno(),
		},
		{
			Name:        "list_executions",
			Description: "List executions (iterations/stages) belonging to a ZenTao project.",
			InputSchema: objSchema(map[string]any{
				"projectId": intProp("Project ID (required)."),
			}, "projectId"),
			Annotations: readAnno(),
		},
		{
			Name:        "get_execution",
			Description: "Get details and effort summary for one ZenTao execution.",
			InputSchema: objSchema(map[string]any{
				"id": intProp("Execution ID (required)."),
			}, "id"),
			Annotations: readAnno(),
		},

		// --- tasks (7) ---
		{
			Name:        "list_tasks",
			Description: "List tasks inside a ZenTao execution with optional status, type, assignee, and keyword filters.",
			InputSchema: objSchema(map[string]any{
				"executionId": intProp("Execution ID (required)."),
				"status":      enumProp("Task status filter.", "all", "wait", "doing", "done", "pause", "cancel", "closed"),
				"type":        enumProp("Task type filter.", "all", "design", "devel", "request", "test", "study", "discuss", "ui", "affair", "misc"),
				"assignedTo":  strProp("Filter by assignee account."),
				"keyword":     strProp("Search keyword matching ID, name, or description."),
				"page":        intProp("Page number starting from 1."),
				"limit":       intProp("Items per page (default 50, max 200)."),
			}, "executionId"),
			Annotations: readAnno(),
		},
		{
			Name:        "get_task",
			Description: "Get full details of one ZenTao task including workhour efforts and action history when available.",
			InputSchema: objSchema(map[string]any{
				"id": intProp("Task ID (required)."),
			}, "id"),
			Annotations: readAnno(),
		},
		{
			Name:        "create_task",
			Description: "Create a new task inside a ZenTao execution.",
			InputSchema: objSchema(map[string]any{
				"execution":  intProp("Execution ID (required)."),
				"name":       strProp("Task title (required)."),
				"type":       enumProp("Task type.", "design", "devel", "request", "test", "study", "discuss", "ui", "affair", "misc"),
				"assignedTo": strProp("Assignee user account."),
				"estStarted": strProp("Estimated start date YYYY-MM-DD."),
				"deadline":   strProp("Deadline YYYY-MM-DD."),
				"pri":        intProp("Priority from 1 (highest) to 4 (lowest)."),
				"estimate":   numProp("Estimated hours."),
				"story":      intProp("Linked story ID."),
				"module":     intProp("Module ID."),
				"fromBug":    intProp("Source bug ID."),
				"desc":       strProp("Task description."),
			}, "execution", "name"),
		},
		{
			Name:        "update_task",
			Description: "Update fields of an existing ZenTao task (core fields via REST v1; status, left, keywords, mailto, and comment via built-in JSON task/edit).",
			InputSchema: objSchema(map[string]any{
				"id":         intProp("Task ID (required)."),
				"name":       strProp("Updated task name."),
				"desc":       strProp("Updated task description (plain text or HTML)."),
				"type":       enumProp("Task type.", "design", "devel", "request", "test", "study", "discuss", "ui", "affair", "misc"),
				"status":     enumProp("Task status.", "wait", "doing", "done", "pause", "cancel", "closed"),
				"assignedTo": strProp("Assignee user account."),
				"pri":        intProp("Priority from 1 to 4."),
				"estimate":   numProp("Estimated hours."),
				"left":       numProp("Remaining hours."),
				"estStarted": strProp("Estimated start date YYYY-MM-DD."),
				"deadline":   strProp("Deadline YYYY-MM-DD."),
				"keywords":   strProp("Comma-separated keywords."),
				"mailto":     strArrProp("User accounts to CC (mailto)."),
				"comment":    strProp("Optional comment recorded with this edit."),
				"story":      intProp("Linked story ID."),
				"module":     intProp("Module ID."),
				"fromBug":    intProp("Source bug ID."),
			}, "id"),
		},
		{
			Name:        "transition_task",
			Description: "Transition a ZenTao task: start, pause, restart, finish, close, activate, cancel, assign, or comment. In ZenTao 20.4, close is only allowed when status is done or cancel; finish accepts consumed, realStarted, and finishedDate.",
			InputSchema: objSchema(map[string]any{
				"id":           intProp("Task ID (required)."),
				"executionId":  intProp("Execution ID (helpful when action=assign)."),
				"action":       enumProp("Transition action.", "start", "pause", "restart", "finish", "close", "activate", "cancel", "assign", "comment"),
				"assignedTo":   strProp("Target user account (required for assign)."),
				"consumed":     numProp("Consumed hours."),
				"left":         numProp("Remaining hours."),
				"realStarted":  strProp("Actual start date YYYY-MM-DD."),
				"finishedDate": strProp("Finished date YYYY-MM-DD."),
				"comment":      strProp("Comment text."),
			}, "id", "action"),
		},
		{
			Name:        "record_task_workhour",
			Description: "Log consumed and remaining workhours on a ZenTao task (ZenTao 20.4 task/recordWorkhour).",
			InputSchema: objSchema(map[string]any{
				"taskId":   intProp("Task ID (required)."),
				"consumed": numProp("Hours consumed (must be > 0)."),
				"left":     numProp("Hours remaining."),
				"date":     strProp("Work date in YYYY-MM-DD format (defaults to today)."),
				"work":     strProp("Brief summary of work completed."),
			}, "taskId", "consumed"),
		},
		{
			Name:        "delete_task",
			Description: "Permanently delete a ZenTao task. Destructive action.",
			InputSchema: objSchema(map[string]any{
				"id": intProp("Task ID to delete."),
			}, "id"),
			Annotations: deleteAnno(),
		},

		// --- bugs (6) ---
		{
			Name:        "list_bugs",
			Description: "List bugs under a ZenTao product with optional status, severity, priority, assignee, and keyword filters.",
			InputSchema: objSchema(map[string]any{
				"productId":  intProp("Product ID (required)."),
				"status":     enumProp("Bug status filter.", "all", "active", "resolved", "closed"),
				"severity":   intProp("Severity filter (1 critical to 4 minor)."),
				"pri":        intProp("Priority filter (1 highest to 4 lowest)."),
				"assignedTo": strProp("Filter by assignee account."),
				"keyword":    strProp("Search keyword matching ID, title, steps, or keywords."),
				"page":       intProp("Page number starting from 1."),
				"limit":      intProp("Items per page (default 50, max 200)."),
			}, "productId"),
			Annotations: readAnno(),
		},
		{
			Name:        "get_bug",
			Description: "Get full details of one ZenTao bug including reproduction steps, resolution, and action history when available.",
			InputSchema: objSchema(map[string]any{
				"id": intProp("Bug ID (required)."),
			}, "id"),
			Annotations: readAnno(),
		},
		{
			Name:        "create_bug",
			Description: "Create a new bug under a ZenTao product.",
			InputSchema: objSchema(map[string]any{
				"product":     intProp("Product ID (required)."),
				"title":       strProp("Bug title (required)."),
				"severity":    intProp("Severity from 1 (critical) to 4 (minor)."),
				"pri":         intProp("Priority from 1 (highest) to 4 (lowest)."),
				"type":        enumProp("Bug type.", "codeerror", "config", "install", "security", "performance", "standard", "automation", "designdefect", "others"),
				"steps":       strProp("Reproduction steps."),
				"execution":   intProp("Execution ID."),
				"story":       intProp("Linked story ID."),
				"task":        intProp("Linked task ID."),
				"module":      intProp("Module ID."),
				"assignedTo":  strProp("Assignee account."),
				"deadline":    strProp("Deadline YYYY-MM-DD."),
				"openedBuild": strArrProp("Affected build IDs or [\"trunk\"]."),
				"os":          strProp("Operating system."),
				"browser":     strProp("Browser."),
				"keywords":    strProp("Keywords."),
			}, "product", "title"),
		},
		{
			Name:        "update_bug",
			Description: "Update fields of an existing ZenTao bug.",
			InputSchema: objSchema(map[string]any{
				"id":          intProp("Bug ID (required)."),
				"title":       strProp("Updated bug title."),
				"severity":    intProp("Severity from 1 to 4."),
				"pri":         intProp("Priority from 1 to 4."),
				"type":        enumProp("Bug type.", "codeerror", "config", "install", "security", "performance", "standard", "automation", "designdefect", "others"),
				"steps":       strProp("Updated reproduction steps."),
				"execution":   intProp("Execution ID."),
				"story":       intProp("Linked story ID."),
				"task":        intProp("Linked task ID."),
				"module":      intProp("Module ID."),
				"deadline":    strProp("Deadline YYYY-MM-DD."),
				"openedBuild": strArrProp("Affected build IDs or [\"trunk\"]."),
				"keywords":    strProp("Keywords."),
			}, "id"),
		},
		{
			Name:        "transition_bug",
			Description: "Transition a ZenTao bug: confirm, assign, resolve, close, activate, or add a comment.",
			InputSchema: objSchema(map[string]any{
				"id":            intProp("Bug ID (required)."),
				"action":        enumProp("Transition action.", "confirm", "assign", "resolve", "close", "activate", "comment"),
				"assignedTo":    strProp("Target user account."),
				"resolution":    enumProp("Resolution when action=resolve.", "fixed", "bydesign", "duplicate", "external", "notrepro", "postponed", "willnotfix", "tostory"),
				"resolvedBuild": strProp("Build ID or trunk when resolving."),
				"resolvedDate":  strProp("Resolved date YYYY-MM-DD."),
				"pri":           intProp("Priority when confirming."),
				"comment":       strProp("Comment text."),
			}, "id", "action"),
		},
		{
			Name:        "delete_bug",
			Description: "Permanently delete a ZenTao bug. Destructive action.",
			InputSchema: objSchema(map[string]any{
				"id": intProp("Bug ID to delete."),
			}, "id"),
			Annotations: deleteAnno(),
		},

		// --- users (2) ---
		{
			Name:        "list_users",
			Description: "List ZenTao team users (account, realname, role, department) to help resolve assignees.",
			InputSchema: objSchema(map[string]any{
				"page":  intProp("Page number starting from 1."),
				"limit": intProp("Items per page (default 200, max 500)."),
			}),
			Annotations: readAnno(),
		},
		{
			Name:        "list_builds",
			Description: "List builds under a ZenTao project or execution for bug opening and resolution.",
			InputSchema: objSchema(map[string]any{
				"projectId":   intProp("Project ID."),
				"executionId": intProp("Execution ID."),
			}),
			Annotations: readAnno(),
		},
	}
}

// ListResponse matches the DBX mcp/tools RPC contract.
func ListResponse() map[string]any {
	return map[string]any{"tools": Tools()}
}
