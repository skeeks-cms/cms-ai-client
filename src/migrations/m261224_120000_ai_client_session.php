<?php

use yii\db\Migration;

/**
 * Sessions of people signed in to SkeekS AI on this site (skeeks\cms\ai\client\Session). Nobody is an account of the site: a row is
 * the hash of a browser's cookie, when it ends, and what the CRM has given — encrypted with a key half of which is the cookie itself, so
 * the table alone opens nothing.
 */
class m261224_120000_ai_client_session extends Migration
{
    public function safeUp()
    {
        if ($this->db->getTableSchema('{{%cms_ai_client_session}}', true) !== null) {
            return;
        }
        $this->createTable('{{%cms_ai_client_session}}', [
            'id'         => "CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY",
            'data'       => $this->binary()->notNull(),
            'created_at' => $this->integer()->notNull(),
            'seen_at'    => $this->integer()->notNull(),
            'expires_at' => $this->integer()->notNull(),
        ], $this->db->driverName === 'mysql' ? 'CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci ENGINE=InnoDB' : null);
        $this->createIndex('cms_ai_client_session__expires', '{{%cms_ai_client_session}}', 'expires_at');
    }

    public function safeDown()
    {
        $this->dropTable('{{%cms_ai_client_session}}');
    }
}
