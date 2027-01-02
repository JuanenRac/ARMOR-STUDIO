/**
 * Interface text of the questions asked before a delicate order, of the notices that say what could not be read, and of restoring a backup.
 * One row per phrase: English, Spanish, German, French, Italian, Japanese, Chinese; Portuguese (of Portugal) follows in PT.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import { cataloguesFromRows, type Row, type RowCatalogues } from "./catalogueRows";

const ROWS: Record<string, Row> = {
  bk_restore_title: ["Restore a backup", "Restaurar una copia", "Eine Sicherung wiederherstellen", "Restaurer une sauvegarde", "Ripristina un backup", "バックアップを復元", "恢复备份"],
  bk_restore_help: ["The chosen backup replaces what the server keeps now, the next time the server starts. What is there now is copied aside first.", "La copia elegida sustituye lo que el servidor guarda ahora, la próxima vez que arranque. Antes se aparta una copia de lo que hay.", "Die gewählte Sicherung ersetzt beim nächsten Start des Servers, was er jetzt speichert. Der jetzige Stand wird vorher beiseitegelegt.", "La sauvegarde choisie remplace ce que le serveur conserve, au prochain démarrage du serveur. L'état actuel est d'abord mis de côté.", "Il backup scelto sostituisce ciò che il server conserva ora, al prossimo avvio del server. Lo stato attuale viene prima messo da parte.", "選んだバックアップは、サーバーの次回起動時に現在の内容と置き換わります。現在の内容は先に別の場所へコピーされます。", "所选备份将在服务器下次启动时替换其当前保存的内容。当前内容会先另行复制保存。"],
  bk_restore_pick: ["Backup to restore", "Copia a restaurar", "Wiederherzustellende Sicherung", "Sauvegarde à restaurer", "Backup da ripristinare", "復元するバックアップ", "要恢复的备份"],
  bk_restore_other_pass: ["Passphrase of that backup (only if it is another one)", "Frase de paso de esa copia (solo si es otra)", "Passphrase dieser Sicherung (nur falls abweichend)", "Phrase secrète de cette sauvegarde (seulement si différente)", "Passphrase di quel backup (solo se diversa)", "そのバックアップのパスフレーズ（異なる場合のみ）", "该备份的口令（仅当不同时）"],
  bk_restore_do: ["Restore at the next start", "Restaurar en el próximo arranque", "Beim nächsten Start wiederherstellen", "Restaurer au prochain démarrage", "Ripristina al prossimo avvio", "次回起動時に復元", "下次启动时恢复"],
  bk_restore_ask: ["Replace everything the server keeps with this backup when it starts again? Changes, users and sessions made after it are lost.", "¿Sustituir todo lo que guarda el servidor por esta copia cuando vuelva a arrancar? Se pierden los cambios, usuarios y sesiones posteriores.", "Alles, was der Server speichert, beim nächsten Start durch diese Sicherung ersetzen? Spätere Änderungen, Benutzer und Sitzungen gehen verloren.", "Remplacer tout ce que le serveur conserve par cette sauvegarde à son redémarrage ? Les changements, utilisateurs et sessions postérieurs sont perdus.", "Sostituire tutto ciò che il server conserva con questo backup al riavvio? Modifiche, utenti e sessioni successivi vanno persi.", "再起動時にサーバーの内容すべてをこのバックアップに置き換えますか。それ以降の変更、ユーザー、セッションは失われます。", "服务器重新启动时用此备份替换其保存的全部内容吗？此后的更改、用户和会话将丢失。"],
  bk_restore_pending: ["This backup will be restored when the server starts again:", "Esta copia se restaurará cuando el servidor vuelva a arrancar:", "Diese Sicherung wird beim nächsten Start des Servers wiederhergestellt:", "Cette sauvegarde sera restaurée au redémarrage du serveur :", "Questo backup verrà ripristinato al riavvio del server:", "このバックアップはサーバーの再起動時に復元されます:", "服务器重新启动时将恢复此备份："],
  bk_restore_cancel: ["Do not restore", "No restaurar", "Nicht wiederherstellen", "Ne pas restaurer", "Non ripristinare", "復元しない", "不恢复"],
  bk_restore_last_ok: ["Last restore: done", "Última restauración: hecha", "Letzte Wiederherstellung: erledigt", "Dernière restauration : faite", "Ultimo ripristino: eseguito", "前回の復元: 完了", "上次恢复：已完成"],
  bk_restore_last_bad: ["Last restore: it failed and nothing was changed", "Última restauración: falló y no se cambió nada", "Letzte Wiederherstellung: fehlgeschlagen, nichts wurde geändert", "Dernière restauration : échec, rien n'a changé", "Ultimo ripristino: fallito, non è cambiato nulla", "前回の復元: 失敗し、何も変更されていません", "上次恢复：失败，未做任何更改"],
  guard_dry_first: ["Try it first with this file and these boxes; then it can be imported.", "Pruébalo antes con este fichero y estas casillas; después se podrá importar.", "Zuerst mit dieser Datei und diesen Haken testen; dann kann importiert werden.", "Faites d'abord un essai avec ce fichier et ces cases ; l'import sera ensuite possible.", "Prima prova con questo file e queste caselle; poi si potrà importare.", "先にこのファイルとこの選択で試してください。その後でインポートできます。", "请先用此文件和这些选项试运行，之后才能导入。"],
  guard_import_ask: ["These parts will be replaced by what the file holds:", "Estas partes se sustituirán por lo que trae el fichero:", "Diese Teile werden durch den Inhalt der Datei ersetzt:", "Ces parties seront remplacées par le contenu du fichier :", "Queste parti saranno sostituite dal contenuto del file:", "次の項目がファイルの内容に置き換わります:", "以下部分将被文件内容替换："],
  guard_retention_ask: ["With a smaller limit the next clean-up deletes older evidence. Save it?", "Con un límite menor la próxima limpieza borrará pruebas antiguas. ¿Guardarlo?", "Mit einer kleineren Grenze löscht die nächste Bereinigung ältere Beweise. Speichern?", "Avec une limite plus basse, le prochain nettoyage supprimera d'anciennes preuves. Enregistrer ?", "Con un limite più basso la prossima pulizia eliminerà prove più vecchie. Salvare?", "上限を下げると、次の整理で古い記録が削除されます。保存しますか。", "降低上限后，下次清理会删除较旧的证据。要保存吗？"],
  guard_ddns_stop_ask: ["Stopping the dynamic name deletes its settings: from outside the house the server can no longer be found by that name. Continue?", "Parar el nombre dinámico borra sus ajustes: desde fuera de casa ya no se encontrará el servidor por ese nombre. ¿Seguir?", "Beim Stoppen des dynamischen Namens werden seine Einstellungen gelöscht: Von außen ist der Server unter diesem Namen nicht mehr erreichbar. Fortfahren?", "Arrêter le nom dynamique efface ses réglages : hors de la maison, le serveur ne sera plus trouvé sous ce nom. Continuer ?", "Fermare il nome dinamico ne cancella le impostazioni: da fuori casa il server non si troverà più con quel nome. Continuare?", "ダイナミックDNSを停止すると設定が削除され、外出先からその名前でサーバーに接続できなくなります。続けますか。", "停止动态域名会删除其设置：在外面将无法再通过该名称找到服务器。是否继续？"],
  guard_pause_broker_ask: ["While the broker is paused no node can report: the house is not watched. Pause it?", "Con el broker en pausa ningún nodo puede avisar: la casa queda sin vigilar. ¿Pausarlo?", "Solange der Broker pausiert, kann kein Knoten melden: Das Haus ist unbewacht. Pausieren?", "Tant que le broker est en pause, aucun nœud ne peut signaler : la maison n'est pas surveillée. Mettre en pause ?", "Con il broker in pausa nessun nodo può segnalare: la casa non è sorvegliata. Metterlo in pausa?", "ブローカーを一時停止するとノードは通知できず、家は監視されません。一時停止しますか。", "代理暂停期间任何节点都无法上报，房屋将无人监护。要暂停吗？"],
  guard_pin_clear_ask: ["Remove the PIN of this person? They can no longer do what needs it:", "¿Quitar el PIN de esta persona? Ya no podrá hacer lo que lo pide:", "Die PIN dieser Person entfernen? Aktionen, die sie verlangen, sind dann nicht mehr möglich:", "Retirer le PIN de cette personne ? Elle ne pourra plus faire ce qui l'exige :", "Rimuovere il PIN di questa persona? Non potrà più fare ciò che lo richiede:", "この人のPINを削除しますか。PINが必要な操作はできなくなります:", "要删除此人的 PIN 吗？需要 PIN 的操作将无法再进行："],
  guard_media_list_failed: ["The list of recordings could not be read; what is shown may be old.", "No se ha podido leer la lista de grabaciones; lo que se ve puede ser antiguo.", "Die Liste der Aufnahmen konnte nicht gelesen werden; die Anzeige kann veraltet sein.", "La liste des enregistrements n'a pas pu être lue ; l'affichage peut être ancien.", "Impossibile leggere l'elenco delle registrazioni; ciò che si vede può essere vecchio.", "録画一覧を読み込めませんでした。表示は古い可能性があります。", "无法读取录像列表，当前显示的内容可能是旧的。"],
  guard_camera_nodata: ["No data", "Sin datos", "Keine Daten", "Aucune donnée", "Nessun dato", "データなし", "无数据"],
  guard_alarms_old: ["The alarms could not be read; the list may be old.", "No se han podido leer las alarmas; la lista puede ser antigua.", "Die Alarme konnten nicht gelesen werden; die Liste kann veraltet sein.", "Les alarmes n'ont pas pu être lues ; la liste peut être ancienne.", "Impossibile leggere gli allarmi; l'elenco può essere vecchio.", "アラームを読み込めませんでした。一覧は古い可能性があります。", "无法读取警报，列表可能是旧的。"],
  guard_no_news: ["No news from the server since {0}. Still trying.", "Sin noticias del servidor desde las {0}. Se sigue intentando.", "Seit {0} keine Nachricht vom Server. Es wird weiter versucht.", "Aucune nouvelle du serveur depuis {0}. Nouvel essai en cours.", "Nessuna notizia dal server dalle {0}. Si continua a provare.", "{0} 以降サーバーから応答がありません。再試行中です。", "自 {0} 起没有服务器的消息，仍在尝试。"],
  guard_port_ask: ["Send these settings to the node? It changes when it warns of a high or low cell.", "¿Enviar estos ajustes al nodo? Cambia cuándo avisa de una celda alta o baja.", "Diese Einstellungen an den Knoten senden? Damit ändert sich, wann er vor hoher oder niedriger Zellspannung warnt.", "Envoyer ces réglages au nœud ? Cela change le moment où il signale une cellule haute ou basse.", "Inviare queste impostazioni al nodo? Cambia quando avvisa di una cella alta o bassa.", "この設定をノードに送りますか。セル電圧の高低を警告する条件が変わります。", "将这些设置发送到节点吗？这会改变其报告单体电压过高或过低的时机。"],
  guard_days_none: ["Tick at least one day.", "Marca al menos un día.", "Mindestens einen Tag ankreuzen.", "Cochez au moins un jour.", "Seleziona almeno un giorno.", "少なくとも1日を選んでください。", "请至少勾选一天。"],
  guard_levels_empty: ["Fill in every level before saving.", "Rellena todos los niveles antes de guardar.", "Vor dem Speichern alle Werte ausfüllen.", "Remplissez tous les niveaux avant d'enregistrer.", "Compila tutti i livelli prima di salvare.", "保存する前にすべての値を入力してください。", "保存前请填写所有阈值。"],
  guard_defaults_ask: ["Put every level back to its factory value?", "¿Devolver todos los niveles a su valor de fábrica?", "Alle Werte auf die Werkseinstellung zurücksetzen?", "Remettre tous les niveaux à leur valeur d'usine ?", "Riportare tutti i livelli al valore di fabbrica?", "すべての値を初期値に戻しますか。", "将所有阈值恢复为出厂值吗？"],
  guard_levels_unread: ["The alarm levels could not be read.", "No se han podido leer los niveles de alarma.", "Die Alarmschwellen konnten nicht gelesen werden.", "Les niveaux d'alarme n'ont pas pu être lus.", "Impossibile leggere i livelli di allarme.", "アラームのしきい値を読み込めませんでした。", "无法读取警报阈值。"],
  guard_node_forget_failed: ["The node could not be forgotten.", "No se ha podido olvidar el nodo.", "Der Knoten konnte nicht vergessen werden.", "Le nœud n'a pas pu être oublié.", "Impossibile dimenticare il nodo.", "ノードを削除できませんでした。", "无法移除该节点。"],
  guard_svc_paused: ["Paused", "En pausa", "Pausiert", "En pause", "In pausa", "一時停止", "已暂停"],
  api_code_bad_signature_file: ["That file is not a signature of a release (.sig2).", "Ese fichero no es la firma de una versión (.sig2).", "Diese Datei ist keine Signatur einer Version (.sig2).", "Ce fichier n'est pas la signature d'une version (.sig2).", "Quel file non è la firma di una versione (.sig2).", "このファイルはリリースの署名 (.sig2) ではありません。", "该文件不是发行版签名（.sig2）。"],
};

const PT: Record<string, string> = {
  bk_restore_title: "Restaurar uma cópia",
  bk_restore_help: "A cópia escolhida substitui o que o servidor guarda agora, da próxima vez que arrancar. O que existe é primeiro copiado à parte.",
  bk_restore_pick: "Cópia a restaurar",
  bk_restore_other_pass: "Frase-passe dessa cópia (só se for outra)",
  bk_restore_do: "Restaurar no próximo arranque",
  bk_restore_ask: "Substituir tudo o que o servidor guarda por esta cópia quando voltar a arrancar? As alterações, utilizadores e sessões posteriores perdem-se.",
  bk_restore_pending: "Esta cópia será restaurada quando o servidor voltar a arrancar:",
  bk_restore_cancel: "Não restaurar",
  bk_restore_last_ok: "Último restauro: feito",
  bk_restore_last_bad: "Último restauro: falhou e nada foi alterado",
  guard_dry_first: "Experimente primeiro com este ficheiro e estas caixas; depois já pode importar.",
  guard_import_ask: "Estas partes serão substituídas pelo que o ficheiro contém:",
  guard_retention_ask: "Com um limite menor a próxima limpeza apaga provas antigas. Guardar?",
  guard_ddns_stop_ask: "Parar o nome dinâmico apaga as suas definições: de fora de casa o servidor deixa de ser encontrado por esse nome. Continuar?",
  guard_pause_broker_ask: "Com o broker em pausa nenhum nó consegue avisar: a casa fica sem vigilância. Colocar em pausa?",
  guard_pin_clear_ask: "Remover o PIN desta pessoa? Deixa de poder fazer o que o exige:",
  guard_media_list_failed: "Não foi possível ler a lista de gravações; o que se vê pode ser antigo.",
  guard_camera_nodata: "Sem dados",
  guard_alarms_old: "Não foi possível ler os alarmes; a lista pode ser antiga.",
  guard_no_news: "Sem notícias do servidor desde as {0}. Continua a tentar.",
  guard_port_ask: "Enviar estas definições ao nó? Muda o momento em que avisa de uma célula alta ou baixa.",
  guard_days_none: "Assinale pelo menos um dia.",
  guard_levels_empty: "Preencha todos os níveis antes de guardar.",
  guard_defaults_ask: "Repor todos os níveis no valor de fábrica?",
  guard_levels_unread: "Não foi possível ler os níveis de alarme.",
  guard_node_forget_failed: "Não foi possível esquecer o nó.",
  guard_svc_paused: "Em pausa",
  api_code_bad_signature_file: "Esse ficheiro não é a assinatura de uma versão (.sig2).",
};

export const guardCatalogues: RowCatalogues = { ...cataloguesFromRows(ROWS), pt: PT };
