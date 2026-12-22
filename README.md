## Liste GTD e descrizioni

In **Azioni**, Prossime azioni mostra la prima azione attiva di ogni progetto e le azioni singole; le azioni con un promemoria interno attivo sono in **Programmate**. **In attesa** e **Prima o poi** sono separate. **Per progetto** conserva la vista completa. Puoi scegliere un contesto suggerito, scriverne uno nuovo o lasciarlo vuoto; la descrizione è facoltativa e può contenere più righe.

Il titolo rimane nella riga Markdown. La descrizione usa il payload `gtddemo:entry` già condiviso con Android; il contesto usa `gtddemo:gtd-context` (UTF-8 codificato in base64url senza padding). Le azioni già salvate senza contesto restano in **Senza contesto**. Per verificare la conservazione di promemoria, deleghe e allegati: `node gtd-actions.test.mjs`.

## Blu Classico (PWA)
Tema cobalto condiviso dalle schermate e variante scura. La Home mantiene l’ordine manuale dei primi tre progetti; Calendario Timeline offre Agenda con griglia mensile senza rimuovere la vista continua. Non cambia lo schema Firebase.

Il test browser `.github/tests/blu-classico.smoke.mjs` usa dati sintetici e intercetta le chiamate Firebase. Con Playwright e Chromium disponibili, servire la directory padre di questo repository con `python3 -m http.server 8493 --bind 127.0.0.1` ed eseguire `JOS_TEST_URL=http://127.0.0.1:8493/just-one-step/ node .github/tests/blu-classico.smoke.mjs` dalla radice del repo. Il test copre Home, progetti, Azioni/GTD, Inbox, revisione, routine, calendario nei due layout, tema scuro, menu sincronizzazione e avvio offline.

### Programmare un’azione dalla Timeline

Apri **Timeline → Orari** e tocca uno spazio futuro libero. Puoi collegare un’azione aperta non ancora programmata oppure crearne una, anche in un progetto. Data e ora sono precompilate e modificabili prima del salvataggio. La pianificazione usa il calendario interno e non scrive su Google Calendar.

### Oggi, Focus, revisione intelligente e aree (v35)

Oggi mantiene l'ordine manuale dei progetti, con accesso diretto alla prima priorità. L'agenda mostra le date e i progetti schedulati, le azioni già programmate e le routine del giorno; gli appuntamenti Google appaiono solo se il calendario è già collegato in sola lettura. Riepilogo espandibile, Focus con timer di sessione facoltativo e completamento dell'azione, e panoramica delle aree.

La revisione distingue progetti senza prossima azione, deleghe da verificare, Inbox, revisioni confermate da almeno sette giorni e revisioni senza data. Le conferme sono locali al dispositivo e all'account, non attestano l'ultimo lavoro svolto. Nessuna scadenza inventata.

Il salvataggio Firebase usa ancora la stessa transazione/versione condivisa con Android. Su revisione concorrente tenta una fusione conservativa delle sezioni e delle righe identificabili, compresi nuovi record Inbox; se le stesse righe sono cambiate, i record sono ambigui o la migrazione è diversa, mantiene la bozza e richiede risoluzione esplicita. Le ricorrenze dei progetti rimangono invariate.

Test di regressione: `node --test *.test.mjs`; `.github/tests/today-focus-merge.smoke.mjs` usa solo fixture sintetiche e un adattatore Firebase simulato.

### Inbox, Note, Date e Programma (v36)

La barra inferiore contiene Home, Inbox, Azioni, Progetti e Revisione; Prima o poi e Note sono nel menu. Inbox mostra soltanto idee da chiarire. Data di cattura e persona sono modificabili nel menu Chiarisci; Elimina richiede conferma. La vista Note unisce, senza migrazione, il gruppo storico `Riferimenti` e le note dei progetti, con accesso alla scheda originale.

Da Chiarisci si può registrare una Data autonoma (giorno e orario facoltativo), oppure aggiungere a un progetto esistente una nota, una data o un'azione. Il testo, gli allegati, la persona, i riferimenti di invio e la data di cattura vengono conservati. La rimozione dall'Inbox avviene soltanto dopo conferma della transazione Firebase che salva entrambi i documenti Markdown; in caso di errore o conflitto ambiguo, l'idea resta in Inbox. Le date autonome usano il blocco `Azioni singole` già condiviso con Android; l'orario è nei dettagli codificati con prefisso `jos-calendar-date-v1|HH:mm|IANA zone`.

Il calendario offre anche Programma: elenco cronologico per giorno, su periodi di 30 giorni, senza ripetere lo stesso evento della medesima fonte. La Timeline mantiene il giorno selezionato e la sua intestazione durante zoom e passaggio Orari/giorni. Nessuna modifica alle ricorrenze dei progetti già esistenti o ai calendari Google.

Test: `node --test *.test.mjs`, `.github/tests/clarification-program.smoke.mjs` (fixture sintetiche, Firebase simulato, inclusa mancata conferma del salvataggio).
