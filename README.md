undefined
## Liste GTD e descrizioni

In **Azioni**, Prossime azioni mostra la prima azione attiva di ogni progetto e le azioni singole; le azioni con un promemoria interno attivo sono in **Programmate**. **In attesa** e **Prima o poi** sono separate. **Per progetto** conserva la vista completa. Puoi scegliere un contesto suggerito, scriverne uno nuovo o lasciarlo vuoto; la descrizione è facoltativa e può contenere più righe.

Il titolo rimane nella riga Markdown. La descrizione usa il payload `gtddemo:entry` già condiviso con Android; il contesto usa `gtddemo:gtd-context` (UTF-8 codificato in base64url senza padding). Le azioni già salvate senza contesto restano in **Senza contesto**. Per verificare la conservazione di promemoria, deleghe e allegati: `node gtd-actions.test.mjs`.
