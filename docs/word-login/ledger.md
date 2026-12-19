# Ledger word-login

- 2026-12-19 19:49 CET Start Lauf A, Branch word-login von origin/main (20dd50d); Basislauf vitest offline gestartet
- 19:50 CET Basis: vitest offline 15 Dateien / 98 Tests gruen auf 20dd50d
- 19:52 CET P2 selbst gebaut (d12fa2f), rot (Template fehlt) -> gruen 20 Tests; echter Start in nginx:alpine (--network none): Standard-CSP unveraendert, zwei Urspruenge angehaengt, `*` und `;`-Injektion -> Exit 1; nginx-Variablen ($host ...) unberuehrt
- 19:53 CET P1 an Bau-Agent (sonnet, Vordergrund, Haupt-Checkout), Brief ~/laeufe/word-login-a/brief-p1.md
- 19:58 CET P1 vom Bau-Agent (4e546e4): Diff gelesen ok; Suite laut Agent 16 Dateien / 154 Tests gruen; Rot-Nachweis selbst (neues Modul + Tests, alte Aufrufstellen aus d12fa2f): 8 rot (401/403 Modelle, Wissen, Query, Chat). Notiert fuer /simplify: Schluessel openwebuiLoginUser doppelt, `in DOMAIN_PROXY_MAP` trifft Prototyp-Namen
- 20:07 CET Locale de vom Bau-Agent (b0eb226): Diff gelesen ok (de vollstaendig, Fallback de->en, zh-cn um 2 fehlende Schluessel ergaenzt); Suite laut Agent 17 Dateien / 161 Tests gruen
- 20:07 CET OWUI-Quellcode geprueft: v0.14.0 (Prod-Basis) gibt token im signin-Body (+ HttpOnly-Cookie token); v0.14.2/0.14.3 geben Browser-Anfragen KEIN Token (nur Cookies), {next_step} bei MFA/Freigabe. Fix selbst 293854f (Code keinToken, Object.hasOwn in istProxyURL), rot 4 -> gruen. Doku selbst (ARCHITECTURE_anmeldung.md neu, sicherheit, Installationsanleitung, Benutzerhandbuch)
- 20:12 CET /simplify: 4 Pruefer (sonnet), umgesetzt bee21c4 (Schluessel-Konstanten, Abgleich in useSettingForm, tote 401/403-Zweige, spaeteMeldung, LocalLanguage); Rest begruendet im Plan. ARCH nachgezogen fcd13ff
- 20:12 CET Abschluss: lint gruen, build gruen, vitest offline 17 Dateien / 164 Tests gruen (suite.sh auf fcd13ff670296562c0d403885faff14134b44acb), tsc unveraendert 22 vorbestehende Fehler (Basis 22); origin/main unveraendert 20dd50d. Keine Security Review, kein Testbericht, keine Uebergabe (Lauf B). Owner-Punkt: OWUI >= 0.14.2 gibt Browsern kein signin-Token (siehe plan.md)
FERTIG-A fcd13ff670296562c0d403885faff14134b44acb
- 2026-12-19 20:14 CET Start Lauf B: Ledger-Ende FERTIG-A geprueft, origin/main unveraendert 20dd50d; Security Review (opus) gestartet, Basislauf suite.sh auf b53ede6
- 20:24 CET Security Review (opus) fertig: 1 hoch (H1 Token nicht an Instanz gebunden), 3 mittel (M1 Plugin-URL ungeprueft, M2 OWUI-Cookies ueber Proxy, M3 Doku Variante-2-Sperre), 6 niedrig (nur notiert); Bericht docs/word-login/security-review.md
- 20:29 CET Fixes vom Bau-Agent (sonnet): 9d7ceda M2, b2e98b3 M1, 705afdb H1+M1; Diff gelesen ok; Rot-Nachweis selbst: neue Tests auf b53ede6 -> 20 rot; Agent: 17 Dateien / 191 Tests gruen. M3 + ARCH final selbst (Doku)
- 20:31 CET Abschluss: lint gruen, build gruen, vitest offline 17 Dateien / 191 Tests gruen (suite.sh auf f40b145e0a0aa10ad0a3782e1ba3685b0140c0ba), tsc unveraendert 22 vorbestehende Fehler; origin/main unveraendert 20dd50d. Niedrig (N1-N6) nur notiert
FERTIG f40b145e0a0aa10ad0a3782e1ba3685b0140c0ba
- 2026-12-19 20:45 CET Lauf word-login-fix (Branch word-login-fix von word-login): M1 Direkt-Ziel nicht an CSP_CONNECT_SRC_EXTRA gebunden. Selbst gebaut (kein Bau-Agent). Rot-Nachweis: neue Tests auf word-login-Stand -> 31 rot; Fix 3d8c776: Userinfo-URLs abgelehnt, envsh schreibt /owui-direkt.json, pruefeOwuiZiel/anmelden nur eigener Ursprung, localhost oder Liste. Im nginx:alpine-Image geprueft (leer/zwei Eintraege). lint gruen, build gruen, vitest offline 18 Dateien / 241 Tests gruen, tsc unveraendert 22 vorbestehende Fehler
FERTIG 3d8c7766eb7ab89d06d2546884c22c6dfd8feba8
