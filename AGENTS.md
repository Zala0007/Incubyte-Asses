# Engineering conventions

- Write and run a behavioral test before implementing a new rule. Verify why it fails and commit the test before the fix. Refactor when there is a concrete improvement.
- Use PostgreSQL integration tests for inventory transactions and run the full quality checks before submission.
- Keep request validation at the HTTP boundary, business rules in feature modules, and state-changing inventory operations transactional.
- Use descriptive commits. Record AI assistance in the commit body followed by two empty lines and the assessment co-author trailer. Preserve original AI sessions in prompts/.
- Keep passwords and local database configuration out of Git.
