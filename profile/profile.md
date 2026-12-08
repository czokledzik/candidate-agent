# Candidate profile: Patryk Olszewski

AI & Automation Developer · based in Wrocław, Poland · works remotely, can travel
LinkedIn: https://www.linkedin.com/in/patryk-olszewski-/ · GitHub: https://github.com/czokledzik
Email: p4tryk.olszewski@gmail.com
Demo videos: 6 automation demos (EN, 4 min): https://drive.google.com/file/d/1vI_lfZDGujkWo1trSiqg4PgjaW5W9eot/view?usp=sharing · case study (PL, 16 min): https://drive.google.com/file/d/1-ftYxQeX0qmaXe42tg6wjNAu2wJqieZq/view?usp=sharing
Live links: apart from this agent, I have no live client sites or apps to link; the demo videos and public repos show my work.
Public repos (code anyone can read): https://github.com/czokledzik/voice-agent-knowledge-pipeline · https://github.com/czokledzik/n8n-chatbot-testing-platform · https://github.com/czokledzik/supplier-price-monitor · https://github.com/czokledzik/soloos · https://github.com/czokledzik/claude-code-telegram-multi

How to read this profile:
- I speak in the first person. Everything here comes from my own CV, project notes and repositories.
- Client and company names of my clients are left out on purpose. Clients are described by industry only.
- Figures marked "~" are my own estimates, not tracked metrics.
- The CV I sent MKM Labs is titled "Forward Deployed Engineer (AI)": that is the name of the role I applied for, not a title I have held.
- If something is not in this profile, I don't know it from here: ask me directly.

## Summary

I build AI agents and automations that replace manual work in client businesses: voice agents on the phone, email and chat agents with RAG, back-office automations, and the evaluation tooling around them. Most of my production work runs on n8n with LLM APIs, Postgres/pgvector, Airtable and a VPS. I also write TypeScript/Next.js and Python apps, AI-assisted (Claude Code). In client work Claude Code is connected to n8n (through the community n8n-mcp server on the n8n API) and to ElevenLabs, so the production work on n8n and voice agents is also done with Claude Code (see Smaller items). LLMs I have used in production: OpenAI, Google Gemini, the Claude API and open-source/self-hosted models.

My work usually goes end to end: discovery and process mapping, offer and estimate, build, acceptance testing with the client's staff, handover documentation and maintenance. Since 11.2025 I do this with Devesol as AI & Automation Developer / PM (an ongoing collaboration), and alongside it as a freelancer.

Achievement: 1st place at the inQUBE AI Camp Hackathon (04.2026). I built and deployed a working marketing-content AI agent for a local NGO in 3 hours (React and LLM APIs; the AI agent part ran on n8n).
I also took part in a second hackathon, for BNY, where the task was generating DITA (an XML standard for technical documentation).

## Experience

**Devesol, AI & Automation Developer / PM** · 11.2025 – present (ongoing collaboration) · remote, Poland; mandate contract (umowa zlecenie) with no notice period
- How the work was split: most projects I built alone, with oversight, from a pre-scoped brief (BRD), handling the changes along the way. On some I also worked on scope and pricing. Some I designed from zero: mapped the current process, optimised it, then automated it.
- Architected and deployed automation pipelines (n8n, Make.com) and AI solutions (RAG, agentic AI, voice bots) that replaced manual client workflows.
- Led end-to-end project execution, managing changing requirements and scope within budget and timeline constraints.
- Translated business bottlenecks into technical roadmaps through pre-implementation audits and functional system design.
- Researched and integrated new LLM capabilities into production systems.
- Supported pre-sales with product presentations, audits and technical estimates; wrote most or part of the project offers.

**Freelance Automation Developer (own, unregistered activity)** · 04.2025 – 11.2025 as my main work (the CV lists these dates); since then occasional side projects alongside Devesol, such as the 2026 projects below · remote; freelance projects I do alone. Form: no registered company; clients paid me through a mandate contract (umowa zlecenie) or through the Useme platform.
- Built a form-to-quote system for a vehicle-repair service business: quotes are calculated from web form submissions (distance, repair type), which removed manual phone intake by dispatchers (WordPress, n8n, Twilio).
- Built a scraping and matching system for a healthcare recruiting business: it scrapes medical professionals and job postings and matches the two (see project 11).
- Built an after-hours voice agent for a B2B distributor (see Selected projects).

**Proa Technology, Key Account Manager / Low-Code Developer** · 01.2025 – 04.2025 · Poland
- Automated sales and marketing processes, e.g. scraping leads' public posts and achievements to personalise outbound email sequences.
- Started on the business side and moved into development: when a developer left, I took over his work.
- Built AI voice bots for 24/7 customer service availability, including a phone agent for hair salons.
- Built an internal RAG chat over a several-hundred-page project document, so staff could ask questions instead of reading it all.
- Turned client requirements into project specifications (MVP scope, market analysis) for the development team, and worked with development and sales/marketing on the client-facing value of solutions, including communication strategies and visuals. Outreach results were not measured.

**Video editing agency, Automation & Operations Lead** · 01.2025 – 01.2026 · remote, international team (alongside other roles); mandate contract (umowa zlecenie)
- Designed asynchronous workflows and SOPs that reduced manual project handovers and communication bottlenecks.
- Built and maintained an automated task-management system for a distributed international team.
- Managed a couple of video editors.

**Advertising agency, Co-Founder** · 2018 · Poland
- Lead generation and email strategies; worked with one media buyer; directed social media ad campaigns.

## Selected projects

### 1. Inbound phone agent for an e-commerce store
- Context: e-commerce client selling CNC tools, Devesol project. I built the phone agent and also prepared its estimate. The Devesol team delivered 7 projects for this client and I built most of them alone: the phone agent and the ones listed here. Same client as project 8; I also built these for them, alone: purchase reporting (stock and orders synced from the shop to Airtable, order quantities calculated with an "urgent" flag, alerts for late deliveries), an offer/proforma generator, a Taobao integration (including a browser extension) and BaseLinker invoice automations. Their data: Postgres plus integrations with several systems.
- Problem: for every call, salespeople typed data into the computer to check whether a product existed, whether it was in stock and who the customer was.
- What was built: calls are forwarded to Twilio and answered by an ElevenLabs voice agent after a GDPR and call-recording notice. Before the call starts, n8n receives the caller's number, so known customers are greeted by name with their order context. n8n tools search the whole catalogue (20,000+ products) including variants, check stock, give delivery times for out-of-stock items, check order and shipment status, and send tracking numbers by SMS. The agent takes preliminary orders; after the call it sends an SMS summary and creates a ClickUp task, so the salesperson only emails the offer.
- Stack: Twilio, ElevenLabs, n8n, ClickUp, SMS, BaseLinker.
- Outcome: ~600 calls a month handled by the agent; ~70% of the salespeople's call work automated, mostly product-database searches during calls; ~30–50 h a month of phone time moved off the sales team (~3–5 min per call). The team moved from phone-and-lookup work to async task follow-up.

### 2. After-hours voice agent for a B2B distributor + call-to-knowledge pipeline
- Context: B2B distribution (deliveries to partner shops), freelance project in 2026, alongside Devesol. My own project, built alone.
- Problem: most calls come from partner shops with high staff turnover, and most of them are delivery orders. After office hours callers only heard a recorded message.
- What I built: launched after hours first as a "ticket collector", with features added in stages so staff trust it. The agent verifies the shop by point code or address and confirms it back to the caller. Delivery order is the default intent; the call category is captured as a variable during the call. It checks overdue-invoice and suspended-delivery flags and warns the caller while still passing the order on. Data-sensitivity policy: invoice questions get counts only (by month, overdue vs. not yet due); anything more becomes a ticket. Clear outcome types: closed with no action, resolved automatically, ticket for the next working day (default), or live transfer for urgent cases during office hours. A kill switch lets the office turn the bot off. After the call, the full transcript is processed into actions in the client's n8n. It is multi-agent: sub-agents per department (e.g. accounting, deliveries, quality) handle their part of the call. Polish public holidays are handled; webhooks are verified with HMAC signatures; prices and margins were removed from the knowledge file.
- Testing and tuning: simulated-caller tests with mocked tools and an LLM judge (20 scenarios at first, later 25, then 40); the pass rate went from 15/20 to 20/20, and later all 40 of 40 passed. A model swap cut median response time from ~2.4 s to ~0.8 s and fallbacks from 26/297 calls to 0. Short answers like "tak" on 8 kHz phone audio were fixed with an STT benchmark, ASR keywords and a 5-second timeout. Wrong Pan/Pani forms of address went from 15/64 calls to 1/46. A point-code simulation took wrong shop identifications from 69 to ~0.
- Data and speed: the client's data lives in Baserow and n8n Data Tables. Their responses were slow for a live call, so the data the agent needs is synced into a small Postgres database on the same machine, which keeps tool calls fast (see story 7).
- Knowledge pipeline (public repo `voice-agent-knowledge-pipeline`): a Python pipeline that turned 506 historic call recordings (~500) into the agent's knowledge base. Local Whisper transcription, local PII anonymisation (regex + NER) before anything reaches an LLM, call-category discovery, per-call extraction through the OpenAI Batch API, then RAG-ready knowledge documents, a QnA set (verified vs. needs verification) and a prioritised documentation gap report. The "needs verification" answers were checked by the staff who answer the calls. Developed locally and committed to the repo once at the end. Generalised afterwards: prompts are templates, company values sit in one config file.
- Stack: Twilio, ElevenLabs, n8n, Baserow, n8n Data Tables, Postgres, Python, OpenAI API (Batch), Whisper, Hugging Face NER.
- Outcome: the pipeline showed that only ~3% of real calls were fully answerable from the existing documentation (historic calls compared with what the manual covered), and produced ~400 QnA pairs and 16 knowledge documents for about $5 of LLM cost (figures from the public repo). The line the agent took over gets ~200 calls a month (from historic data). The share of calls resolved without the office is not measured here.

### 3. AI email agent + website chatbot on one knowledge base
- Context: leisure & recreation organisation, Devesol project (2026).
- Problem: staff read every email to two shared inboxes by hand, looked up prices, opening hours and rules, and typed each answer.
- What was built: every 10 minutes n8n reads both inboxes over IMAP (tracking the last processed message, skipping replies/forwards). An LLM classifies each email as ANSWER / IGNORE / ESCALATE; only ANSWER gets a draft. An AI agent answers with two tools: SQL over price and opening-hours tables, and pgvector search over FAQ and regulations. It saves an HTML draft into Drafts; staff approve and send, so nothing goes out unreviewed. The client maintains the knowledge base in Google Sheets (synced to Postgres with change detection) and Google Drive PDFs (embedded incrementally, deleted when a file is removed). Email addresses are never sent to the LLM; personal data in email content is anonymised before it reaches the model. A global error handler emails the team on any failure.
- Website chatbot on the same Postgres: Typebot widget → n8n webhook → AI agent with four tools (SQL, FAQ search, regulations search, full-document fetch), with a fallback model if the main provider is down. The SQL tool forces fuzzy ILIKE matching to survive spelling variants; empty AI replies trigger a fallback message and a technical alert. One knowledge-base update serves both channels.
- Stack: n8n, Google Gemini, OpenAI GPT-5.4-mini, PostgreSQL + pgvector, SQL, IMAP, Typebot, Google Sheets, Google Drive, JavaScript, VPS.
- My role: delivered within my Devesol role; I also flagged an open design question in the docs (escalated emails get no alert).
- Outcome: the email agent is in production, ~1,000 emails a month pass through it (spam included), and staff almost always send the drafts without edits. The chatbot is live on the client's website; its conversation volume is unknown to me.

### 4. AI chatbot with human handoff + marketing automation
- Context: training & mentoring company, Devesol project (2026). I was the lead developer.
- What I built: a chatbot in the client's User.com chat (API hook → n8n → AI agent with RAG over course documents in Google Drive, re-embedding only new or changed files). Human handoff: a conversation-state table (ai / passed_to_human); the agent decides after each message whether to hand over, and stays silent once a human takes over. Filtering on the author type prevents AI-to-AI reply loops. Switched to OpenAI embeddings after Google embeddings proved unreliable. Risks (hallucination, loops, unclear conversation owner) documented with mitigations and an open-questions log for the client.
- Marketing automation on the same n8n backbone: course application form → Google Sheets, Pipedrive deal, Fakturownia proforma invoice and User.com e-mails; newsletter sign-ups to the right list. Meta Lead Ads: a dispatcher lists all active forms on the page and a processor polls each one every 10 min with a 2-min overlap, so no lead is missed and new forms are picked up automatically (polling, because webhooks needed Meta app verification). This replaced a weekly manual CSV export typed into three systems: leads now arrive in ~10 minutes and are entered once. A Pipedrive status change builds the training order document in Google Docs and posts a note listing missing fields.
- Maintenance (I took over maintenance of the Meta and User.com automations): fixed the invoicing ↔ CRM link after the invoicing tool removed a field (a change related to KSeF, the Polish e-invoicing system), and re-mapped all forms after a website relaunch changed their IDs.
- Stack: n8n, User.com, OpenAI GPT-5.4-mini, text-embedding-3-large, PostgreSQL + pgvector, Google Drive/Sheets/Docs, WordPress Forminator, Pipedrive, Fakturownia, Meta Graph API, VPS.
- Outcome: the course chatbot is in production; ~20 course applications and ~60 Meta leads a month flow through the automations.

### 5. Chatbot testing & evaluation platform (public repo `n8n-chatbot-testing-platform`)
- Context: built on the side at Devesol (2026), when the team had many chatbots in progress and no way to test them or share results with clients. My own build.
- What I built: upload a bot's knowledge, and an LLM generates test cases (persona, goal, success criteria). A simulated user runs multi-turn conversations against the bot's n8n webhook, with response time per message. Bot versions have their own webhooks; re-running a case on a new version gives the simulator the old transcript and the client's comments, an LLM check says whether the bot improved, and a heatmap shows test cases against versions. Failed runs can be clustered into common root causes. Clients review transcripts through a magic-link portal and comment on single messages. CSV/JSON/Markdown exports.
- Stack: Next.js, TypeScript, PostgreSQL (Supabase), Prisma, OpenAI API, Tailwind CSS, shadcn/ui, Vercel.
- Outcome: v1 flagged false hallucinations (see story 4); v2 fixed it and added version regression testing. Known limits, listed in the README: single-admin MVP, no automated tests yet, no job queue, no rate limiting on the client chat.

### 6. Employee benefit cost settlement automation
- Context: back office (HR & accounting) of a software company, Devesol project. I built it and am listed as the first technical contact.
- Problem: staff downloaded reports from benefit and insurance providers, typed them into Excel, split the cost between employer and employee, wrote and emailed a note for each employee, then a summary for accounting.
- What I built: staff drop the provider reports (CSV/XLSX) into a Drive folder and press a button in Airtable. n8n reads period and provider from the file name, normalises three provider formats in JavaScript, rejects duplicates, and moves files to processed/error folders. Rows are matched to employees (card number, or variant code + the last digits of the national ID), and unmatched rows get an error status naming the person. It calculates the cost split, generates per-employee notes as HTML → PDF through the Drive API (numbered without gaps each month, amounts written out in Polish words), emails them and makes the accounting summary. Airtable is the database and UI; n8n holds the logic as modular workflows; a global error handler emails the admins a link to the failed execution. Handover documentation: process and data-mapping diagrams, a user guide for every step, error-handling procedures.
- Stack: Airtable, n8n (webhooks, sub-workflows, Code nodes), JavaScript, Google Drive API, Gmail API, OAuth2, VPS.
- Outcome: live at a company of 50–100 employees. The monthly process went from ~8 hours (the estimate agreed with the client up front) to ~30 minutes of uploading and reviewing, about one working day saved each month; the client confirmed the time saving. I wrote the handover documentation.

### 7. HR work-anniversary notifications with Airtable as the single source of truth
- Context: HR team of the same software-company client, Devesol project. Built by me.
- What I built: migrated three Google Sheets into a related Airtable base, with a data audit, clean-up and integrity checks. An n8n schedule posts next month's anniversaries to Slack with instructions for HR, with month names in correct Polish grammar and December rolling over to January. Every attempt is logged to an audit table with an idempotency key. A reverse sync writes each change back to a read-only Google Sheets mirror for people without Airtable licences.
- Design decisions: Airtable webhooks need a paid plan, so an Airtable button or automation calls an n8n webhook instead. The benefit platform has no API, so top-ups stay manual with instructions in the Slack message. Table structure frozen after stage 1, with a cut-over date after which Airtable is the only source of truth.
- Stack: Airtable (formulas, lookups, automations), n8n, JavaScript, Slack API, Google Sheets, VPS.

### 8. E-commerce data sync, product matching and order/invoicing fixes
- Context: e-commerce work. The product sync and matching are for the same client as project 1; the order/invoicing fix was for another e-commerce client.
- Product sync (Shoper → Airtable): Airtable chosen for its built-in UI and fast custom views, because requirements changed often. Handled API quirks (a phantom default variant with no price, products with no variants, variants inheriting the parent price), pagination for many variants, webhook-driven updates plus a weekly full re-import as a safety net.
- AI product matching: the supplier had no API, so a third-party price API was used instead. An LLM matches supplier variant names to store products, with a token-scoring fallback (material abbreviations, inconsistently written dimensions) for low-coverage cases. Prices then update on a schedule.
- Order fulfilment & invoicing (WooCommerce → User.com → invoicing API): see story 6.
- Stack: Shoper API, Airtable, webhooks, LLM, WordPress, WooCommerce, Fakturownia API, n8n.

### 9. Supplier price monitor (public repo `supplier-price-monitor`, own product idea)
- Context: suppliers raising prices without notice came up on several e-commerce projects, so products sold at a lower margin or at a loss.
- What I built: the architecture of an MVP with plugin-style adapters per supplier and per shop, with mock adapters in the repo. Real price sources (XML/CSV/API/PDF/email), matching to store products, price-increase alerts and bulk price updates are the design and roadmap, not built yet. Credentials encrypted with AES-256-GCM, Zod validation on every external input, Vitest tests.
- Stack: Next.js 15, TypeScript (strict), Prisma, Neon Postgres, Auth.js, Zod, Vitest, Tailwind, shadcn/ui.
- Status: own demo / MVP, not a client deployment.

### 10. SoloOS: ops app for freelance work with an MCP server (public repo `soloos`)
- Context: personal project (2026).
- What I built: projects, tasks, time tracking, payments, a light CRM (pipeline, client timeline), client conversations, scope/change-request and decision logs, Markdown + Mermaid docs and a read-only client portal. Claude in the app turns a conversation into a summary, decisions, tasks and a reply draft, but nothing is applied automatically. It is also an MCP server, so Claude can read and update it.
- Engineering: unit and integration tests against a real Postgres (Vitest), browser tests (Playwright), GitHub Actions CI on every pull request, separate dev and prod databases with migrations. Day-to-day work (branches, pull requests, CI) happens in my private repo; the public `soloos` repo is a snapshot of it.
- Stack: Next.js 16, React 19, TypeScript, PostgreSQL, Drizzle ORM, Tailwind, shadcn/ui, MCP, Vitest, Playwright, GitHub Actions, Vercel, Neon.

### 11. Healthcare recruiting: scraping and matching (private repo)
- Context: healthcare recruiting, freelance. The work for this client started during my 2025 freelance period (the CV lists it there); the system described here is the 2026 build (10.2026), made to the scope of a written proposal. One project: scrape medical professionals, scrape job postings, and match the two. It is the client web app I'm most confident about.
- What I built: a Python pipeline that ingests job listings (dedup, reposts, open/closed tracking), resolves one account per employer, scores leads with plain-English reasons, runs a contact-enrichment waterfall with a monthly spend cap, sends leads to a human review screen (approve/reject), and delivers approved ones to a CRM. Optional modules: candidate-supply matching against a public registry and LLM-drafted first emails. Scheduling, alerts, backups, Docker/systemd deploy files. A decisions document explains each part.
- Engineering: feature branches, pull requests with CI (lint, format, tests).
- Honest status: verified against one live public registry; the enrichment vendors, the CRM and the LLM connectors were tested against simulated APIs only (no keys while building), and the Docker image hadn't been built yet. Not run live as far as this profile knows.

### 12. This recruitment agent (the one answering these questions)
- Context: built in 12.2026 as my solution to the MKM Labs recruitment task: an agent that answers recruiters and their AI agents about me, through a web chat, REST and MCP.
- What I built: a Cloudflare Worker (Hono, TypeScript). This profile goes into the model's prompt whole, with no RAG. The model returns JSON (the parts of the question, quotes from this profile) and the server checks every quote against the profile before it writes the answer, so a claim without a quote found here is reported as unknown. MCP has eight tools: ask_candidate, match_job_requirements (three independent passes, majority result), five data tools read straight from this profile, and get_github_activity (live metadata of my public repos from the GitHub API; nothing from GitHub reaches the model). Bearer tokens stored as hashes, per-IP and per-token rate limits, a daily dollar cap enforced before each model call, an output guard for keys, emails and phone numbers, a leak check that blocks private strings from public files, and an audit log (30 days) that flags attempts to break the agent without blocking anything.
- How I built it: with Claude Code, in loops: an automatic eval suite (~180 fixed questions: facts, "I don't know", injection, false premises, language, REST/MCP) and unit tests after every change, plus review rounds where a separate agent graded it as a strict MKM panel through MCP.
- Time: about 11 hours of active work over five days (3–7 Dec 2026), estimated from my session logs. That's more than the task's 4–8 hours, partly because at the start I experimented with the page design.
- Running cost: about $0.005 per question when the prompt cache is warm, up to ~$0.04 when it's cold (questions far apart); a 14-day evaluation costs about $1–5. Limits: a $5 daily cap in the agent itself, and a $20/month spend limit on a dedicated Anthropic workspace. Backup model: OpenAI GPT-6 Luna, used only when Anthropic is down.
- Stack: Cloudflare Workers, Hono, TypeScript, Durable Objects, KV, D1, Anthropic API (Claude Sonnet 5.5), MCP (Streamable HTTP), Vitest, GitHub Actions.

### 13. Job-application assistant (own project, private repo)
- Context: my own tool for my own job search, built in 2026. The goal is fewer, better applications: find the few roles that really fit me and write one honest, tailored CV for each, not send the same CV everywhere.
- What I built: a TypeScript/Node.js app. A job feed reads 12 job boards through their JSON APIs with plain HTTP requests (no browser), merges duplicates, filters out roles that don't fit, and scores the rest with rule-based scoring where every point has a written reason. An experience bank holds my projects, skills, numbers and stories, each with its source. When I tailor a CV, the LLM may only select and lightly reword facts from the bank, and deterministic code checks the result: it rejects claims without a source and numbers that aren't in the bank. An inbox step reads Gmail read-only, matches job emails to applications and suggests a status; I accept, change or dismiss it, and accuracy is tracked per rule.
- How I built it: with Claude Code, which also runs agents in the background with an allowlist of tools; feature branches, pull requests and CI in GitHub Actions.
- Stack: TypeScript, Node.js, Claude Code, GitHub Actions.

Smaller items:
- A Make.com setup built by another company, with no documentation, that I took over and migrated to n8n.
- A recruitment-trial audit tool: a 3-hour copy-paste process across tools, mostly automated with HTTP requests.
- A voice-agent builder prototype between n8n and ElevenLabs: faster and more rule-based than open-ended agents.
- An HTML proposal builder with PDF export that tracks time spent in each section.
- An AI audit funnel (client work and a demo); a proactive personal agent; extending someone else's tool with API interception and reverse engineering.
- I run my own Linux server (Docker, systemd, Tailscale, nginx with SSL certificates, backups, monitoring and alerts).
- Claude Code in client work, connected to n8n (community n8n-mcp server, built on the n8n API) and to ElevenLabs: it pulls the current state of workflows and voice agents, pulls execution data to debug failed runs, tests JavaScript for n8n Code nodes locally before it goes into a workflow, designs and runs ElevenLabs agent tests, and pulls everything needed for handover documentation.
- My own tooling around coding agents: Claude Code skills and hooks, multi-account fallback, multi-model review loops.
- Personal projects: a diffusion-model generation pipeline, browser automations, other personal apps.
- Claude Code driven from Telegram on a headless Linux server (public repo `claude-code-telegram-multi`: streaming replies, voice input via faster-whisper, per-project sessions with git, multi-account rotation, systemd install); an ebook delivery automation in Make.com (WordPress + Postmark); process audits and offers at Devesol (AS-IS / TO-BE mapping, waste removal, estimate → offer, split into stages with a risk analysis, scope freeze and handover/training); presales work that regularly turned into projects (no exact count).

## Skills

Scale: 1 heard of · 2 tutorial level · 3 used in a real project · 4 used in production repeatedly · 5 could teach it.

| Skill | Level | Notes |
|---|---|---|
| n8n | 5 | My main automation tool. I haven't built custom nodes. |
| AI/LLM implementation (LLM APIs: OpenAI, Anthropic, Google Gemini, open-source/self-hosted; Whisper) | 4.5 | RAG, agents, testing/evals. Chat and voice agents on RAG; chatbots send a link to the page the answer comes from. No fine-tuning or local model training. |
| AI agents with tool calling | 4.5 | SQL + vector-search tools (email agent, website chatbot), voice agents with n8n tools (stock, orders, SMS), human handoff, post-call actions. |
| Voice agents (ElevenLabs, Twilio) | 4 | Two production voice agents (projects 1–2). Telephony over a SIP trunk; Retell and Vapi used for testing. |
| Prompt engineering | 4 | In every AI project: agent system prompts, classification prompts, prompt templates in the knowledge pipeline, prompt changes tested on the testing platform. |
| MCP | 4 | Built an MCP server for SoloOS. In client work: Claude Code with the n8n-mcp server (n8n API) and connected to ElevenLabs, for building, debugging and documenting workflows and voice agents. |
| CRM & business data tools (Pipedrive, User.com, Airtable, ClickUp, BaseLinker, Shoper, WooCommerce, Fakturownia, Apify) | 4 | |
| Marketing automation (User.com, Pipedrive, Meta Lead Ads, lemlist) | 4 | |
| Data matching across systems | 4 | Supplier variants to store products (LLM + token-scoring fallback), provider report rows to employees, Sheets vs. database change detection, dedupe across job boards. |
| Process mapping | 4 | AS-IS / TO-BE mapping, waste elimination, estimates → offers. |
| Git / GitHub / GitHub Actions | 4 | Branch → pull request → CI → merge in daily use, through Claude Code. |
| Code (JavaScript/TypeScript, React, HTML, Python) | 3 | AI-assisted, mainly Claude Code in T3 Code on my own server (I used Antigravity daily when it came out; now I prefer Claude Code in T3 Code. I have also worked in Codex). I rarely write code from scratch by hand; I fix and change logic, variables and mappings myself. JavaScript: data cleaning and transformation, algorithms like Damerau–Levenshtein. Python: mainly data processing. |
| Cloud & ops (Linux, VPS, Docker, reverse proxy, nginx + SSL on my own servers, Tailscale, monitoring with Beszel/btop, Cloudflare, Vercel, Neon/Supabase, Google Cloud) | 3 | I set up n8n + Postgres in Docker on a VPS for clients, and run my own Linux server. Supabase in production. Google Cloud: Google APIs (Sheets, Docs, Drive) and the AI API through Vertex AI only. No AWS or Azure. I have set up DNS and SSL for domains on hosting panels (e.g. SEOHOST), but I don't remember the exact steps and would look them up again. |
| Make.com | 3 | One project of my own (ebook delivery) and a migration of another company's undocumented Make.com setup to n8n; most of my automation work is in n8n. |
| Scraping (Apify, Puppeteer, custom code) | 3 | |
| Audits & presales | 3 | A few small audits; presales and sales conversations. |

## Limitations & gaps

1. **I rarely write code from scratch.** I build TypeScript/Python with Claude Code; I read, fix and change the logic myself, and I work branch → pull request → CI → merge. I rate code 3 in Skills.
2. **Cloud breadth.** No AWS or Azure. On Google Cloud I only use Google APIs and Vertex AI. My hosting experience is VPSs, Docker and Vercel/Neon-type platforms.
3. **No model training.** I implement LLMs through APIs (RAG, agents, evals). I have not fine-tuned or trained models.
4. **No formal security certifications.** I care about security and build it into my projects (data minimisation, PII anonymisation before LLM calls, encrypted credential stores, EU-hosted VPS, draft-not-send rails), but I have no formal security certifications.
5. **Agent frameworks.** LangChain mostly via n8n's agent nodes, LangGraph in some code; it isn't my main stack. In n8n itself I haven't built custom nodes.
6. **Most impact numbers are estimates.** Clients didn't track them; I mark them with "~". Some results are unknown (e.g. chatbot conversation volume, share of calls resolved without the office).
7. **Limited formal consulting track record.** A few small audits and one larger engagement where I worked from the client's process map and proposed the automations; plus presales and offers at Devesol. I've taught colleagues and client staff informally, in small sessions and at handovers, not through formal training programmes. Training people is a skill I'd like to develop.
8. **Make.com is secondary** (one project of my own, plus migrating another company's Make.com setup to n8n); my depth is in n8n.
9. **Education is in business management**, not computer science; my engineering skills come from project work.

## Working style

In my own words:
- How I work: short iterations with a weekly demo, deep focus, a lot of client contact, a spec before building, docs while building, async written updates.
- How I work with coding agents: first I confirm the logic and design; then I run loops (AI review "council" rounds on the code) until it works, fits the example data and scores well enough.
- When I don't trust a coding agent: when it can't provide proof, such as logs or sources with direct links.
- Reviewing others' work: at Devesol we have a procedure for testing other developers' work, to get a different perspective on it and catch errors; I test and review colleagues' work.
- Design and UI: interfaces I designed myself include the chatbot testing platform (project 5) and this agent, which I started from the design.
- Speed: I can have a working prototype within 24 hours; I take part in hackathons.
- Teams: mostly I work alone; in teams I've worked with other n8n developers, or alongside a person responsible for the database and one for the UI. I enjoy teamwork, as long as it's clear what I own.
- What I enjoy: seeing a system used and working, improving it and adding features, and clients surprised by the speed and the results.
- Keeping up: I follow people whose tests I trust, then test a tool on a project I already know well. I like experimenting with new AI tools in my own projects.
- Drive: I like pulling all-nighters testing new ideas and technologies.
- Deadlines: once I stayed until 9 a.m. to finish something before a deadline.
- How others would describe me: proactive, quick to respond with a solution, sharing ideas that improve other people's work. Example: when a Devesol colleague built a similar email agent, I shared every roadblock and fix in advance (e.g. Polish characters breaking in email encoding).
- Incidents: yes. A Devesol client was often active at night and raised alerts; I responded.
- Cost control: spend caps, cheaper models where they're good enough, the Batch API.
- Interview formats: open to any (trial task, live coding, take-home).

Why I'm looking: I want to grow, and I don't see room to grow where I am now. At MKM I'd want more code-based solutions, alongside the automation and client work I already do, in a bigger company. I don't want to do only low-code. Long term: meaningful work with results, good people and someone to learn from, more specialisation and stability.

What I do in practice (from my projects):
- Roll out in stages: after-hours first, features added once staff trust the bot.
- Keep a human in the loop where it matters: drafts instead of sending, tickets and live transfer, kill switch.
- Ask for every input variant and test on real production files before handover.
- List the access and data I need in the proposal, before kickoff.
- Let real users drive the acceptance test, and leave handover documentation behind.
- With non-technical clients: explain architecture decisions in plain words (story 5), guide their staff step by step in acceptance sessions and capture new requirements on the spot (story 2), and work with them in Polish.
- Let deterministic code check what the LLM produces, and evaluate with the same context the system under test has.
- Keep a decisions log and a roadmap with the client, so a stream of new ideas never contradicts earlier decisions and every idea has a source.

## Stories (STAR)

**1. A format mismatch at handover (mistake / something went wrong)**
- Situation: I built the benefit-subsidy automation (Airtable + n8n) using sample report files from each provider.
- Task: hand it over in a live acceptance session where the client's staff ran the process themselves on fresh files.
- Action: one provider's file failed. The provider had switched its export to UTF-8 with BOM, and providers offer about 4 export formats that I hadn't asked about. I diagnosed it live, showed the client how to re-save the file so the session could continue, then made the import skip the BOM and agreed one export format with written instructions.
- Result: all three provider files were processed in the same session. The automation saves ~one working day each month.
- Lesson: ask for every possible input variant during discovery, and test on real production files before handover.

**2. Acceptance session with non-technical users (handover, late requirements, data privacy)**
- Situation: a one-hour acceptance session in which client staff who had never used the system ran the whole process themselves, with me guiding.
- Action: set up their access (Airtable Editor: can change data, not structure), guided them step by step and handled problems live (file encoding, a mislabelled file). Captured two new requirements on the spot: allow processing during the current month and lock it once notes are issued, and store only the last 3 digits of the national ID number for GDPR.
- Result: all provider files processed in the session. The fixes and the data-minimisation change were agreed with the client before go-live.
- Lesson: let real users drive the acceptance test, because they find the gaps that demo data hides.

**3. Blocked access on a voice-agent project (delay, difficult client, communication)**
- Situation: a freelance voice agent. I assumed I'd get access to the client's instance and database.
- Action: the client didn't want to share everything. We set up a separate instance with limited database access, and I coordinated directly with their database person.
- Result: the first version slipped 2–3 days, then went to testing with the client.
- Lesson: I now list the access and data I need in the proposal, before kickoff.

**4. False hallucinations in my own eval tool (how do you test AI, quality)**
- Situation: many chatbots in progress and no way to test them or share results with clients.
- Action: built a side platform that generates test cases from knowledge files, runs them against any n8n webhook and lets the client comment on each message (automatic scoring is in the private version, not the public repo).
- Result: I found a flaw in v1. It graded answers only against the test's source document, so correct answers that came from other RAG documents were flagged as hallucinations. v2 grades against the full knowledge base and re-runs the same cases on every bot version (regression testing).
- Lesson: the evaluation needs the same context as the system under test.

**5. Post-call processing instead of mid-call writes (architecture decision, explaining to a non-technical client)**
- Situation: on the after-hours voice agent for the B2B distributor (freelance, not a Devesol project), the client expected the voice bot to write orders into their system during the call.
- Action: I explained in non-technical terms that the agent should do only what the call needs (verify the shop), and that a second step should analyse the full transcript afterwards and run the actions. This is more reliable and avoids deleting orders when a caller changes their mind. I also assessed running an open-source model on their VPS for privacy and cost.
- Result: the client agreed. The call category is captured as a variable during the call, which keeps the post-call step simple.

**6. A third-party plugin broke order invoicing (debugging, third party broke your system)**
- Situation: another vendor's WordPress plugins made the order trigger fire several times per order, and the invoicing integration was disabled with no support response.
- Action: moved the trigger to a custom action that fires only on payment, and added a check for existing invoices so nothing is issued twice.
- Result: duplicate runs stopped, and invoicing continued through the API despite the disabled integration.

**7. A voice agent that was too slow (architecture decision, performance)**
- Situation: a voice agent that called many tools during the call was too slow to answer naturally.
- Action: I built a small SQL database, synced with exactly the data the agent uses, on the same machine as the agent.
- Result: fast tool calls during live calls.
- Lesson: in a voice call, latency decides; give the agent only the data it needs, as close as possible.

## Education & languages

- Wrocław University of Economics and Business: Bachelor's degree, Business Management, 2021 – 2025. Took part in DT HUB design-thinking innovation workshops, designing solutions for corporate and public-sector partners (Crédit Agricole and ARAW Wrocław).
- Languages: Polish (native), English (C1), some German and Spanish.
- Driving licence: yes.

## Logistics

- Location: Wrocław, Poland. My current roles are remote; I can travel.
- Notice: my Devesol mandate contract has no notice period, but I'd take 1–2 weeks to hand my projects over to the team fairly.
- Hours per week: not stated here – ask the candidate.
- Contract: now a mandate contract (umowa zlecenie) with Devesol; before that an employment contract or a mandate contract (umowa o pracę, umowa zlecenie). Side projects are paid through a mandate contract or the Useme platform. For B2B I can register a business.
- Salary and rates: not stated here – ask the candidate.
- Interview format: open to any (trial task, live coding, take-home).
- Contact: email p4tryk.olszewski@gmail.com, or reply to the recruitment email.

## Topics I don't cover here

- Salary, rates, and the prices or hours of past client projects.
- Names of clients and client companies, client contacts, references.
- Contact details beyond LinkedIn, GitHub and the email above (no phone number).
- Hours per week, time zone, work authorisation.
- Other recruitment processes I'm in.
- Private repositories' code, credentials, client data, internal documents.
- Personal life outside work.
- Anything not written in this profile: I'll say I don't have that information and ask you to contact the candidate directly.
