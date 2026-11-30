// Every MCP tool's human-facing metadata, in one place. The registerTool wrapper in
// app/api/mcp/route.ts stamps `title` and `annotations` from here onto each tool and
// refuses to register a name that is missing, so the connected model and the code can
// never disagree about what a tool does. Clients use the hints to decide what to
// confirm with the user first. `kind` is one field rather than two booleans so a tool
// can't be declared read-only and destructive at once.
//
// kind:
//   read        — reads only; changes nothing.
//   write       — purely additive: creates something new and overwrites nothing.
//   destructive — overwrites, removes, cancels or bulk-applies existing state
//                 (every update/delete, and the approval transitions, which rebuild
//                 or delete your copy of a shared transaction).
//
// openWorldHint is false throughout: every tool acts on the caller's own ledger,
// never on an open-ended external domain like the web.
//
// Import-free on purpose so the unit test can load it.

export type ToolKind = 'read' | 'write' | 'destructive'

type ToolEntry = { title: string; kind: ToolKind }

export const MCP_TOOLS = {
  get_net_worth: { title: 'Get net worth', kind: 'read' },
  get_holdings: { title: 'Get holdings', kind: 'read' },
  get_balances: { title: 'Get account balances', kind: 'read' },
  get_expected_interest: { title: 'Get expected interest', kind: 'read' },
  get_income_expense: { title: 'Get income and expenses', kind: 'read' },
  validate_my_transactions: { title: 'Validate transactions', kind: 'read' },

  list_transactions: { title: 'List transactions', kind: 'read' },
  find_similar_transactions: { title: 'Find similar transactions', kind: 'read' },
  get_transaction: { title: 'Get transaction', kind: 'read' },
  create_transaction: { title: 'Create transaction', kind: 'write' },
  create_transactions: { title: 'Create transactions in bulk', kind: 'write' },
  record_payment: { title: 'Record payment', kind: 'write' },
  convert_future_transaction: { title: 'Convert scheduled transaction', kind: 'write' },
  update_transaction: { title: 'Update transaction', kind: 'destructive' },
  delete_transaction: { title: 'Delete transaction', kind: 'destructive' },

  list_heads: { title: 'List heads', kind: 'read' },
  get_head: { title: 'Get head details', kind: 'read' },
  list_assets: { title: 'List assets', kind: 'read' },
  get_asset: { title: 'Get asset details', kind: 'read' },
  create_head: { title: 'Create head', kind: 'write' },
  create_asset: { title: 'Create asset', kind: 'write' },
  update_head: { title: 'Update head', kind: 'destructive' },
  set_interest_settings: { title: 'Set interest rate card', kind: 'destructive' },
  delete_head: { title: 'Delete head', kind: 'destructive' },
  update_asset: { title: 'Update asset', kind: 'destructive' },
  delete_asset: { title: 'Delete asset', kind: 'destructive' },
  reorder_siblings: { title: 'Reorder heads or assets', kind: 'destructive' },

  list_tags: { title: 'List tags', kind: 'read' },
  get_tag: { title: 'Get tag', kind: 'read' },
  create_tag: { title: 'Create tag', kind: 'write' },
  add_transactions_to_tag: { title: 'Add transactions to tag', kind: 'write' },
  update_tag: { title: 'Update tag', kind: 'destructive' },
  delete_tag: { title: 'Delete tag', kind: 'destructive' },
  remove_transactions_from_tag: { title: 'Remove transactions from tag', kind: 'destructive' },
  set_transaction_tags: { title: 'Set transaction tags', kind: 'destructive' },

  list_templates: { title: 'List templates', kind: 'read' },
  create_template: { title: 'Create template', kind: 'write' },
  update_template: { title: 'Update template', kind: 'destructive' },
  delete_template: { title: 'Delete template', kind: 'destructive' },

  get_attachment: { title: 'Get attachment', kind: 'read' },
  add_attachment: { title: 'Add attachment', kind: 'write' },
  request_attachment_upload: { title: 'Request attachment upload link', kind: 'write' },
  delete_attachment: { title: 'Delete attachment', kind: 'destructive' },

  list_requests: { title: 'List approval requests', kind: 'read' },
  find_user: { title: 'Find user', kind: 'read' },
  notify_linked_user: { title: 'Notify linked user', kind: 'write' },
  list_sent_notifications: { title: 'List sent notifications', kind: 'read' },
  approve_request: { title: 'Approve request', kind: 'destructive' },
  reject_request: { title: 'Reject request', kind: 'destructive' },
  cancel_request: { title: 'Cancel request', kind: 'destructive' },
  revert_request: { title: 'Revert request', kind: 'destructive' },
  accept_all_from: { title: 'Accept all requests from a user', kind: 'destructive' },

  get_tax_computation: { title: 'Get tax computation', kind: 'read' },
  get_settings: { title: 'Get settings', kind: 'read' },
  update_settings: { title: 'Update settings', kind: 'destructive' },
} as const satisfies Record<string, ToolEntry>

export type McpToolName = keyof typeof MCP_TOOLS

export function is_mcp_tool_name(name: string): name is McpToolName {
  return Object.hasOwn(MCP_TOOLS, name)
}

export function tool_annotations(name: McpToolName) {
  const { title, kind } = MCP_TOOLS[name]
  return {
    title,
    readOnlyHint: kind === 'read',
    destructiveHint: kind === 'destructive',
    openWorldHint: false,
  }
}
