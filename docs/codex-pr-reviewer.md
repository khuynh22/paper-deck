# Codex PR review

Set `OPENAI_API_KEY` under **Settings → Secrets and variables → Actions**.
GitHub Actions runs Codex when a repository PR opens, receives a push, reopens,
is marked ready, or changes base. Fork and Dependabot PRs lack the credentials
for this workflow and skip it. A missing key fails the review job with a setup
message.

Codex publishes a comment review on the reviewed commit. The existing checks
and code-owner approval govern merging. To verify setup, rerun a review workflow
and check for a successful publish job and its review on the PR.
