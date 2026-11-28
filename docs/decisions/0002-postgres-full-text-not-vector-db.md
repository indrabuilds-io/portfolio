# 0002 — PostgreSQL full-text search instead of a vector database

**Situation.** DocuDesk must find passages inside documents and answer questions with the page they came from.

**Decision.** Store text per page with a generated `tsvector`, rank with `ts_rank_cd`, and quote real passages. No extra service.

**Cost.** Keyword search misses synonyms ("car" vs "vehicle"). Semantic search is on the roadmap; answers stay checkable because
they always quote stored text.
