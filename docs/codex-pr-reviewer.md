# Codex pull request reviews

Hosted Codex reviews use the connected ChatGPT plan’s Codex allowance.

1. Connect `khuynh22/paper-deck` to Codex. [GitHub integration setup](https://learn.chatgpt.com/docs/third-party/github)
2. Select PaperDeck in Codex. Under **Review code**, turn on **Automatic review** and choose **All PRs**. [Codex review settings](https://chatgpt.com/settings/code-review)
3. Open a pull request and check that Codex posts a review. For an on-demand review on an existing pull request, comment `@codex review`.

Codex follows the review rules in `AGENTS.md`. GitHub’s required CI checks and code-owner approval still apply.
