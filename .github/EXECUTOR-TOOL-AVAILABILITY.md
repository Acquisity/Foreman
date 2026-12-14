# Executor tool availability audit

Intercom is retired and is no longer an Executor app: its rows below are history, and Foreman calls none of its tools (ENG-24495).

Under Executor v2 (ENG-18244) each v1 integration below is a v2 app of the same name, reached at `<slug>.<tool>` where the slug replaces `_` with `-`. Exceptions keep a second account apart: `foreman_vercel_billing_api`, `foreman_stripe_api_sandbox` and `planetscale_org` (slug `planetscale-org`, the org bearer-key PlanetScale connection); the audits below describe the v1 connections they were taken on.

On about 7 Dec 2026 PlanetScale's MCP server dropped the `planetscale_` prefix from its tool names, and renamed five: `get_insights` is now `get_branch_insights`, `get_invoice_line_items` is `list_invoice_line_items`, `get_organization_billing_payment_method` is `get_payment_method`, `list_cluster_sizes` is `list_organization_cluster_sizes` and `list_regions_for_organization` is `list_organization_regions`. The manifests and the `planetscale.readQuery` binding use the new names (ENG-24457); the tables below keep the names of their audit. The write and payment-method tools are now `execute_write_query` and `update_payment_method`, and nothing in Executor v2 enforces their exclusion by name (ENG-24465).

Audited the live installed catalog on 2026-09-07 against the shared `foreman` toolkit and the pre-migration connection definitions at `119bb01`. The earlier lists were snapshots of selected tools, not a complete inventory of provider reads. This audit adds 90 operations across 11 connections, bringing the shared toolkit to 720 selected operations at that audit, after the Autumn expansion. The later Vercel REST addition below brings the checked-in manifest to 1,072 selected operations. No provider credential, grant, or endpoint was changed.

## Restored operations

| Connection | Added | Operations |
| --- | ---: | --- |
| axiom | 4 | `getmonitor`, `services_getchanges`, `services_getedgehistory`, `services_getmap` |
| inngest | 16 | `fetch_account`, `get_experiment`, `get_sandbox`, `get_sandbox_process`, `get_sandbox_process_output`, `list_experiments`, `list_sandbox_processes`, `list_sandboxes`, `list_session_keys`, `list_session_runs`, `list_sessions`, `query_insights_prompt`, `read_sandbox_file`, `stream_sandbox_logs`, `stream_sandbox_process_output`, `wait_sandbox_process` |
| intercom | 3 | `get_article`, `list_articles`, `search_articles` |
| jam | 1 | `getvideochapters` |
| modem | 1 | `modem_agent_get_run` |
| neon | 31 | `fetch`, `get_ai_gateway`, `get_auth`, `get_branch`, `get_data_api`, `get_default_branch`, `get_doc_resource`, `get_function`, `get_neon_auth_config`, `get_operation`, `get_postgres_database`, `get_postgres_endpoint`, `get_postgres_role`, `get_snapshot_schedule`, `get_storage`, `list_auth_trusted_domains`, `list_branches`, `list_docs_resources`, `list_functions`, `list_functions_custom_domains`, `list_operations`, `list_postgres_databases`, `list_postgres_endpoints`, `list_postgres_roles`, `list_project_members`, `list_project_permissions`, `list_regions`, `list_snapshots`, `list_storage_buckets`, `list_storage_objects`, `search` |
| openrouter | 10 | `generate_image`, `generate_speech`, `get_endpoint_uptime_history`, `get_preset`, `install_ori_harness`, `list_presets`, `list_task_classifications`, `ping`, `spawn_ori_eval`, `transcribe_audio` |
| planetscale | 13 | `planetscale_get_branch_schema`, `planetscale_get_invoice_line_items`, `planetscale_get_organization_billing_payment_method`, `planetscale_get_payment_method_setup`, `planetscale_get_postgres_logs`, `planetscale_get_query_tag`, `planetscale_list_cluster_sizes`, `planetscale_list_invoices`, `planetscale_list_query_error_executions`, `planetscale_list_query_error_patterns`, `planetscale_list_query_tag_summaries`, `planetscale_list_query_tags`, `planetscale_list_regions_for_organization` |
| posthog | 4 | `characterize_metric_anomaly`, `conversations_views_retrieve`, `metric_names_list`, `query_metrics` |
| resend | 6 | `get_email_metrics`, `get_webhook_event`, `list_broadcast_clicked_links`, `list_broadcast_recipients`, `list_webhook_event_attempts`, `list_webhook_events` |
| stripe | 1 | `stripe_analytics` |

OpenRouter image generation, speech generation, and transcription follow the accepted model-inference capability; they can consume credits. Its Ori tools return instructions and do not install software or run evaluations merely by being invoked. Inngest session keys name application grouping fields, not authentication secrets, as described in [Inngest Sessions](https://www.inngest.com/docs/features/events-triggers/sessions). Account event/signing keys are different and remain excluded.

Intercom article reads are available alongside the existing help-center helper. PlanetScale full-schema reads are available; callers should filter and summarize inside Executor before returning results, because full schemas can exceed the output limit. The existing bounded query and schema helpers remain preferred for ordinary triage.

## Remaining exclusions from connected providers

These 135 non-Vercel operations remain excluded under the previously retained read-only provider surfaces and credential handling. They are documented here for review; this table does not assert that the user personally selected every individual exclusion. Linear remains fully available, and existing selected writes on other connections are unchanged. The 65 Vercel REST exclusions are counted separately below.

| Connection | Reason | Excluded operations |
| --- | --- | --- |
| autumn | Billing and catalog mutations; customer creation; organization-rule changes. Autumn remains read-only as requested. | `attach`, `createbalance`, `createentity`, `createplan`, `createreward`, `createschedule`, `getorcreatecustomer`, `updateagentrules`, `updatecatalog`, `updatecustomer`, `updateplan`, `updatesubscription` |
| axiom | Dashboard, monitor, and notifier mutations; feedback submission. | `createdashboard`, `createmonitor`, `createnotifier`, `deletedashboard`, `deletemonitor`, `deletenotifier`, `sendfeedback`, `updatedashboard`, `updatedashboardchart`, `updatemonitor`, `updatenotifier` |
| inngest | Function execution, events, reruns, cancellation, environment/webhook/score changes, sandbox commands or writes, and account event/signing credentials. | `cancel_run`, `create_env`, `create_sandbox`, `create_score`, `create_webhook`, `destroy_sandbox`, `exec_sandbox`, `fetch_account_event_keys`, `fetch_account_signing_keys`, `invoke_function`, `patch_env`, `rerun`, `send_event`, `signal_sandbox_process`, `start_sandbox_process`, `sync_app`, `write_sandbox_file` |
| intercom | Internal-note writes, article creation/update, and feedback submission. | `add_internal_note`, `create_article`, `submit_mcp_feedback`, `update_article` |
| jam | Comments, reactions, recording/folder/link changes and deletion. | `addreaction`, `createcomment`, `createfolder`, `createrecordinglink`, `deletecomment`, `deletefolder`, `deletejam`, `deleterecordinglink`, `editcomment`, `removereaction`, `updatefolder`, `updatejam`, `updaterecordinglink` |
| lucent | Issue status changes; the retained provider grant is read-only. | `update_issue` |
| modem | CRM changes and agent invocation, messaging, or cancellation; the retained grant is for data reads. | `add_people_to_company`, `bulk_update_topics`, `create_companies`, `merge_companies`, `merge_people`, `merge_topics`, `modem_agent_cancel_run`, `modem_agent_invoke`, `modem_agent_send_message`, `update_companies`, `update_people`, `update_topic` |
| openrouter | Feedback submission. Inference, generation, transcription, and instruction-only tools are enabled. | `send_feedback` |
| planetscale | SQL writes and billing payment-method changes. | `planetscale_execute_write_query`, `planetscale_update_payment_method` |
| resend | Email sending, contact/campaign/template changes, automation, credential/connector changes, suppression changes, webhook replay, and editor/share actions. The agreed Resend surface remains read-only. | `add_contact_to_segment`, `add_suppression`, `batch_add_suppressions`, `batch_remove_suppressions`, `cancel_broadcast`, `cancel_email`, `compose_broadcast`, `compose_template`, `connect_to_editor`, `create_api_key`, `create_automation`, `create_broadcast`, `create_contact`, `create_contact_import`, `create_contact_property`, `create_domain`, `create_domain_claim`, `create_segment`, `create_template`, `create_topic`, `create_webhook`, `disconnect_from_editor`, `duplicate_automation`, `duplicate_template`, `manage_events`, `publish_template`, `remove_api_key`, `remove_automation`, `remove_broadcast`, `remove_contact`, `remove_contact_from_segment`, `remove_contact_property`, `remove_domain`, `remove_segment`, `remove_suppression`, `remove_template`, `remove_topic`, `remove_webhook`, `replay_webhook_event`, `revoke_oauth_grant`, `send_batch_emails`, `send_broadcast`, `send_email`, `send_event`, `share_email`, `update_api_key`, `update_automation`, `update_broadcast`, `update_contact`, `update_contact_property`, `update_contact_topics`, `update_domain`, `update_email`, `update_segment`, `update_template`, `update_topic`, `update_webhook`, `verify_domain`, `verify_domain_claim` |
| stripe | Stripe API writes, account/permission management, and feedback submission. | `manage_stripe_accounts`, `send_stripe_mcp_feedback`, `stripe_api_write` |

Exa, Sentry, and the authored helper API connections have no excluded operations. Neon and PostHog now include their full currently installed catalogs; their existing provider-side scope/configuration still applies. Vercel now uses the REST connection described below. Personal Supermemory remains separate as requested. Executor administration and an unused duplicate Linear connection remain outside the company toolkit.

## Verification

The live policy comparison must match the manifest exactly. Representative provider calls verify actual dispatch separately from catalog inclusion; a provider authorization failure or unavailable schema is not evidence of a toolkit denial. Enabling a tool does not expand its provider grant. At catalog-audit commit `14e3850`, `pnpm validate` passed all 672 tests (before the typed-helper refactor changed the suite), and the live policy and connection comparison passed. Representative calls passed for Neon region listing, PostHog metric-name listing, OpenRouter health, Inngest session-key listing, and Intercom article listing. Resend email metrics reached the connection but failed with `oauth_reauth_required`: no refresh token is stored, so it needed reauthorization at that audit; this is historical failure evidence, not a fresh check of its current grant. Other restored operations were catalog-reviewed rather than individually exercised. That audit predates the Vercel REST setup below. Stripe account discovery uses `list_available_accounts_or_orgs`; the retired `get_stripe_account_info` is no longer an expected operation.

## Vercel REST connection (2026-09-07)

Imported the official [Vercel OpenAPI document](https://openapi.vercel.sh/) as `foreman_vercel_api`, using `https://api.vercel.com` and the owner-provided Foreman-scoped bearer credential. All 417 operations are installed. The shared `foreman` toolkit allows the connection and overrides it with 65 exact blocks: the installed delete, remove, and revoke operations, plus `projects.pauseProject`, `user.requestDelete`, both `edgeCache.dangerouslyDeleteBy*` operations, `vcr.clearRepositoryPermissions`, and `projects.batchRemoveProjectEnv`. The manifest records every blocked address and the 352 currently allowed addresses, bringing the selected company catalog to 1,072. Ordinary updates, deployment creation and deployment cancellation remain enabled as requested. Provider scope remains unchanged.

Browser verification confirmed 65 blocked and 352 enabled operations. The owner-reported Foreman preview smoke test passed discovery, project metadata, deployment listing and build logs, with HTTP 200 and no writes. Runtime logs are discoverable but were not exercised in that test. This REST surface does not promise the hosted MCP's toolbar, documentation-search, or protected-URL helpers. The empty OAuth-only Vercel integration is retained but unused; callback approval is no longer required for the working REST connection.

## Raindrop connection (2026-10-03)

Raindrop (`https://mcp.raindrop.ai/mcp`, integration `raindrop`, org connection `foremanRaindrop`) holds evidence about how Acquisity's own AI features behaved: LLM events, traces, signals, issues, and cost. The `foreman` and `foreman-support` toolkits each mount `raindrop.*` with 35 exact read approvals, recorded in both manifests, bringing them to 1,107 and 304 selected operations. The widget catalog carries no Raindrop operation. The other 23 installed tools fall to the default deny:

| Group | Reason | Excluded operations |
| --- | --- | --- |
| Writes | Issue, dataset, annotation, memory, dashboard, experiment, signal, and feedback mutations; the surface is read-only. Dataset writes stay excluded until the eval capture step is built. | `annotate_items`, `close_signal_session`, `create_dashboard`, `create_dataset`, `create_experiment`, `create_memory`, `delete_memory`, `edit_dashboard`, `refine_signal`, `submit_feedback`, `update_dataset_members`, `update_issue`, `update_memory` |
| Credential | Returns the ingest write key. | `get_write_key` |
| Raindrop Triage agent | Starts or follows a Raindrop-side investigation. | `ask_agent_question`, `get_agent_conversation`, `get_agent_progress` |
| Signal sessions | Start, read, or refine a signal-building session. | `get_signal_session`, `get_signal_session_code`, `get_signal_session_status`, `label_signal_batch`, `refine_signal_session`, `start_signal_session` |

Verified through both toolkit endpoints at setup: 35 tools visible, `list_projects` returned data, and `get_write_key` returned `tool_blocked`.

## AI Acquisition Slack reads (ENG-16255, 2026-10-26)

`foreman_aia_slack_api` (spec `.github/executor/specs/aia-slack.json`) is a new custom connection on the existing `ai_acquisition_notifi` bot token for the AI Acquisition Community workspace. The shared toolkit selects its four GET operations: `conversations.list` (private channels only), `conversations.history`, `conversations.replies`, and `users.info`. The token has write scopes, so the spec is the only thing keeping it read-only: no `chat.*`, `files.*`, `conversations.join`, `conversations.invite`, `conversations.create`, or other write method is defined. `search.messages` needs a user token and is not available. Installed and verified as connection `foremanAiaSlackApi` on 2026-10-27 (ENG-16494): the four paths in the manifest are the installed paths, reached through the raw Executor gateway. Foreman's typed helpers for them went with its dispute work (ENG-22910); retiring the Stripe dispute write connection once listed here is ENG-23188.
