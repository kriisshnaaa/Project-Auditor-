// ruleid: ai.cors-wildcard-credentials
cors({origin: '*', credentials: true});
// ok: ai.cors-wildcard-credentials
cors({origin: 'https://example.invalid', credentials: true});
// ok: ai.cors-wildcard-credentials
cors({origin: '*', credentials: false});
