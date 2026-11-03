# Signage table (as found in the repo, commit 845ea54)

Source: `site/manager.html` L597–612 (client-side JavaScript). Not used by the server or by `server/e2e-test.js`. The model is not involved; these strings are fixed.

## Signal word (by severity)

| Severity | ko | vi | uz | zh | en |
|---|---|---|---|---|---|
| High | 위험 | NGUY HIỂM | XAVFLI | 危险 | DANGER |
| Medium | 경고 | CẢNH BÁO | OGOHLANTIRISH | 警告 | WARNING |
| Low | 주의 | THẬN TRỌNG | EHTIYOT BOʻLING | 注意 | CAUTION |

## Hazard name (by category)

| Category (table key) | Live app slug | ko | vi | uz | zh | en |
|---|---|---|---|---|---|---|
| Fall | falls | 추락 | TÉ NGÃ | YIQILISH | 坠落 | FALL |
| Electrical | electrical | 감전 | ĐIỆN GIẬT | TOK URISHI | 触电 | ELECTRIC SHOCK |
| Fire | fire | 화재 | CHÁY | YONGʻIN | 火灾 | FIRE |
| Heat | heat | 고온 | NHIỆT ĐỘ CAO | YUQORI HARORAT | 高温 | HEAT |
| Chemical | chemical | 화학물질 | HÓA CHẤT | KIMYOVIY MODDA | 化学品 | CHEMICAL |
| Other | other | 위험 요소 | NGUY HIỂM | XAVF | 危险 | HAZARD |

The Korean sign line is `signal — hazard` (for example `위험 — 추락`). The manager renders one line per selected language.

## Known issues in this table

- **Collisions:** vi `NGUY HIỂM` and zh `危险` are both a High signal word and the Other hazard name. An Other / High sign reads "NGUY HIỂM — NGUY HIỂM" / "危险 — 危险".
- **Slug mismatch:** the live app sends `falls`, the table uses `Fall`. The mapping is `CAT_DISPLAY` in `manager.html` L958. Lookup is case-sensitive, so `Falls` falls back to Other. The server accepts `Falls` unchanged (probe P2).
- **Not a legal document:** the strings are the repo's own choices. Nothing here has been checked against an official KOSHA or ISO sign standard. A real site needs that check.

Machine-readable copy: `signage_table.json`.
