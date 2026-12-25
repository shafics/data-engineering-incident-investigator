# Security policy

The supported line is v1.0.x. Use the repository's private security reporting feature when available. If unavailable, request a private reporting channel with no exploit, contact details or incident data in the public request. Provide the version, affected operation and a minimal synthetic reproduction privately. Report organizational incidents internally.

## Threat model

Untrusted exports may be malicious, huge, misleading, or include credentials and instructions. The analyzer treats content as data. It runs a fixed grammar over mapped columns and never evaluates SQL or commands from inputs. DOM output uses escaped text. Strict file, graph, row and join limits constrain work. A worker timeout bounds the ordinary web path. No archives can be imported. CLI paths are explicitly selected and checked for symlinks, traversal and hidden files. Do not use this CLI in shared writable directories or with elevated rights. Filesystem races, malformed data, local resource exhaustion, misleading input and malicious browser or OS components remain risks.

The public site serves a restrictive CSP and uses a local worker. Check downloaded artifacts and pinned dependency changes. A checksum detects accidental mismatches. It cannot authenticate a compromised release channel. Never act on an output without human validation.
