#!/bin/sh
# core → content → roguelike の順に連結して engine.js を作る(ブラウザはこれを<script>に埋め込む)
cd "$(dirname "$0")"
{ cat core.js; echo; cat content-versk.js; echo; cat roguelike.js; echo
  echo 'if (typeof module !== "undefined") module.exports = { CFG, CFG_DEFAULT, SKILLS, skillInfo, skOf, ITEMS, RELICS, STATUSES, PARTY_ALL, AIMS, ENEMIES, ENEMY_AI, ACTIONS, ENCOUNTERS, NODE, MAPS, STAGES, TRADERS, Battle, Run, Bots, Smart, simulate, simulateRun, saveRun, loadRun, saveBattle, loadBattle, spdOf, makeMember, FRAG_NEED, BRIBE, LAST_STAGE, TRUE_STAGE, artilleryOn, UNLOCKS, newMeta, metaStart, metaSync, metaTotals, isUnlocked, lockedRelics, unlockName, unlockOf, DIFFS, diffOpen, metaFix, ROLE_POOL, TRAITS, diffMods, TIER_NAME, autoGrow, skillMaxLv, skLv, SKILL_LV_MAX, LAYER, TRADER_NAME, textW, LOG_W, ROLE_NAME, itemCap, ITEM_MAX, autoItem, ASC, ASC_MAX, VEST_FX, VEST_MAX, VEST_ASH, PRAYERS, vestName, vestLines, vestSum, makeVestige, vestOfRun, vestGrant, vestBreak, vestDropNew, vestPray, vestReroll, vestPolish, vestLock, vestFix, metaCheck, vestAshOf, VEST_TIER, VEST_COST, PITY, rollFx, capOf };'
} > ../engine.js
