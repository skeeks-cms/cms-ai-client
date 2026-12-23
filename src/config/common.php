<?php
/**
 * SkeekS AI for clients on this site. Values of the project — params group, `cmsAiClient` (README, «Настройки»); without them
 * nothing of the package is there. The secret is never a parameter: a file or an environment variable (Client::secret()).
 *
 * @var array $params
 */

return ['params' => ['cmsAiClient' => $params['cmsAiClient'] ?? []]];
