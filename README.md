## Liste GTD e descrizioni

In **Azioni**, Prossime azioni mostra la prima azione attiva di ogni progetto e le azioni singole; le azioni con un promemoria interno attivo sono in **Programmate**. **In attesa** e **Prima o poi** sono separate. **Per progetto** conserva la vista completa. Puoi scegliere un contesto suggerito, scriverne uno nuovo o lasciarlo vuoto; la descrizione è facoltativa e può contenere più righe.

Il titolo rimane nella riga Markdown. La descrizione usa il payload `gtddemo:entry` già condiviso con Android; il contesto usa `gtddemo:gtd-context` (UTF-8 codificato in base64url senza padding). Le azioni già salvate senza contesto restano in **Senza contesto**. Per verificare la conservazione di promemoria, deleghe e allegati: `node gtd-actions.test.mjs`.

## Blu Classico (PWA)
Tema cobalto condiviso dalle schermate e variante scura. La Home mantiene l’ordine manuale dei primi tre progetti; Calendario Timeline offre Agenda con griglia mensile senza rimuovere la vista continua. Non cambia lo schema Firebase.

Il test browser `.github/tests/blu-classico.smoke.mjs` usa dati sintetici e intercetta le chiamate Firebase. Con Playwright e Chromium disponibili, servire la directory padre di questo repository con `python3 -m http.server 8493 --bind 127.0.0.1` ed eseguire `JOS_TEST_URL=http://127.0.0.1:8493/just-one-step/ node .github/tests/blu-classico.smoke.mjs` dalla radice del repo. Il test copre Home, progetti, Azioni/GTD, Inbox, revisione, routine, calendario nei due layout, tema scuro, menu sincronizzazione e avvio offline.

### Programmare un’azione dalla Timeline

Apri **Timeline → Orari** e tocca uno spazio futuro libero. Puoi collegare un’azione aperta non ancora programmata oppure crearne una, anche in un progetto. Data e ora sono precompilate e modificabili prima del salvataggio. La pianificazione usa il calendario interno e non scrive su Google Calendar.
