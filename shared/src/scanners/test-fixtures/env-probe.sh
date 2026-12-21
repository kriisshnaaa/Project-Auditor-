#!/bin/sh
# Trusted test tool: fail if any service credential reaches the scanner.
if [ "${DATABASE_URL+x}" = x ] || [ "${ANTHROPIC_API_KEY+x}" = x ] || [ "${GROQ_API_KEY+x}" = x ]; then
  exit 9
fi
case "$1" in
  dir) printf '%s\n' '[]' ;;
  scan) printf '%s\n' '{"results":[],"errors":[]}' ;;
  *) exit 2 ;;
esac
