"""Recognize agent commands in changed repository hooks."""
import re
AGENTS = ('codex', 'claude', 'gemini', 'opencode', 'cursor-agent', 'aider')
TOKEN = re.compile(r'(?:(?<![A-Za-z0-9_.])(?<![A-Za-z0-9_.]-)|(?<=\\[ntrvf0]))(?:%s)(?![A-Za-z0-9_-])'
                   % '|'.join(re.escape(agent) for agent in AGENTS))
