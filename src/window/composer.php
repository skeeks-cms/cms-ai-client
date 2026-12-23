<?php

/**
 * The composer of a client: files stay in the browser until the message is sent, so nothing of the CMS uploads is needed here.
 * Two pieces of the shared markup (panel.php): $attachments and $editor.
 */

return [
    'attachments' => '<input type="file" id="sx-ai-files" multiple hidden tabindex="-1"><div class="sx-ai-attached-list" data-sx-attach-list></div>',
    'editor' => '<input type="hidden" id="sx-ai-message"><div class="sx-ai-editor" data-sx-rte-editor contenteditable="plaintext-only" role="textbox" aria-multiline="true" aria-label="Сообщение" data-placeholder="Напишите сообщение…"></div>',
];
