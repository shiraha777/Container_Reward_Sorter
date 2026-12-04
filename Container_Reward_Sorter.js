// ==UserScript==
// @name         重新排序补给箱中的战舰
// @name:zh-CN   重新排序补给箱中的战舰
// @name:en      Container Reward Sorter
// @namespace    https://github.com/shiraha777/Container_Reward_Sorter
// @version      2026-12-05
// @description  用于战舰世界军火库网页版的脚本，对补给箱中的战舰列表进行简易重新排序：未获得的在前，已获得的在后，方便玩家确认自己未获得和已获得的战舰。
// @description:zh-CN  用于战舰世界军火库网页版的脚本，对补给箱中的战舰列表进行简易重新排序：未获得的在前，已获得的在后，方便玩家确认自己未获得和已获得的战舰。
// @description:en  Sort the warships in containers: unobtained ones first, acquired ones last;
// @author       shiraha
// @match        https://armory.worldofwarships.asia/*
// @match        https://armory.worldofwarships.com/*
// @match        https://armory.worldofwarships.eu/*
// @match        https://armory.wowsgame.cn/*
// @icon         https://wows-web-static.wgcdn.co/metashop/1a69ae8c/favicon.png
// @run-at       document-idle
// @noframes
// @grant        GM_getValue
// @grant        GM_setValue
// @license      MIT
// ==/UserScript==

(function () {
    "use strict";

    const TOOLBAR_ATTR = "data-wows-lootbox-toolbar";
    const CONTROL_ATTR = "data-wows-lootbox-control";
    const HIDDEN_ATTR = "data-wows-lootbox-hidden";
    const STYLE_ID = "wows-lootbox-filter-style";
    const STORAGE_PREFIX = "wows-lootbox-filter.";

    const I18N = {
        zh: {
            labels: {
                visibility: ["显示全部", "仅显示未获得", "仅显示已获得"],
                tier: ["等级降序", "等级升序"],
                rarity: ["稀有度降序", "稀有度升序"],
            },
            titles: {
                visibility: "切换显示范围",
                tier: "按战舰等级切换升序/降序",
                rarity: "按战舰稀有度切换升序/降序",
            },
            ownedTexts: ["已获得"],
        },
        en: {
            labels: {
                visibility: ["Show All", "Unowned Only", "Owned Only"],
                tier: ["Tier Desc", "Tier Asc"],
                rarity: ["Rarity Desc", "Rarity Asc"],
            },
            titles: {
                visibility: "Change visibility",
                tier: "Toggle warship tier sort direction",
                rarity: "Toggle warship rarity sort direction",
            },
            ownedTexts: ["Acquired", "Obtained", "Owned"],
        },
        ja: {
            labels: {
                visibility: ["すべて表示", "未取得のみ", "取得済みのみ"],
                tier: ["ランク降順", "ランク昇順"],
                rarity: ["レア度降順", "レア度昇順"],
            },
            titles: {
                visibility: "表示範囲を切り替え",
                tier: "艦艇ランクの昇順/降順を切り替え",
                rarity: "艦艇レアリティの昇順/降順を切り替え",
            },
            ownedTexts: ["取得済み", "獲得済み"],
        },
    };

    const language = (navigator.language || "en").toLowerCase().split("-")[0];
    const messages = I18N[language] || I18N.en;
    const OWNED_TEXTS = Object.values(I18N)
        .flatMap((locale) => locale.ownedTexts)
        .concat("已获得");

    const GROUP_TITLES = {
        tier5to7: "lootbox_reward_group_list3",
        tier8to9: "lootbox_reward_group_list2",
        tier10rare: "lootbox_reward_group_list1",
    };

    const RARITY_VALUES = {
        common: 1,
        uncommon: 2,
        rare: 3,
        epic: 4,
        legendary: 5,
    };

    const ROMAN_VALUES = {
        I: 1,
        II: 2,
        III: 3,
        IV: 4,
        V: 5,
        VI: 6,
        VII: 7,
        VIII: 8,
        IX: 9,
        X: 10,
    };

    const state = {
        visibility: 0,
        tierDirection: "desc",
        rarityDirection: "desc",
        primarySort: "tier",
    };

    const storage = {
        get(key, fallback) {
            try {
                if (typeof GM_getValue === "function") {
                    const value = GM_getValue(key, fallback);
                    return value === undefined ? fallback : value;
                }
            } catch (error) {
                console.debug("[补给箱战舰筛选] 读取脚本存储失败", error);
            }

            try {
                const raw = localStorage.getItem(`${STORAGE_PREFIX}${key}`);
                return raw === null ? fallback : JSON.parse(raw);
            } catch {
                return fallback;
            }
        },

        set(key, value) {
            try {
                if (typeof GM_setValue === "function") GM_setValue(key, value);
            } catch (error) {
                console.debug("[补给箱战舰筛选] 写入脚本存储失败", error);
            }

            try {
                localStorage.setItem(`${STORAGE_PREFIX}${key}`, JSON.stringify(value));
            } catch {
                // 某些隐私模式会禁用 localStorage；此时仍可使用 GM_setValue。
            }
        },
    };

    function restoreState() {
        const savedVisibility = Number(
            storage.get("visibility", storage.get("sortByInventory_idx", 0))
        );
        if (Number.isInteger(savedVisibility) && savedVisibility >= 0 && savedVisibility <= 2) {
            state.visibility = savedVisibility;
        }

        const savedTierDirection = storage.get(
            "tierDirection",
            Number(storage.get("sortByTier_idx", 0)) === 1 ? "asc" : "desc"
        );
        if (savedTierDirection === "asc" || savedTierDirection === "desc") {
            state.tierDirection = savedTierDirection;
        }

        const savedRarityDirection = storage.get(
            "rarityDirection",
            Number(storage.get("sortByRarity_idx", 0)) === 1 ? "asc" : "desc"
        );
        if (savedRarityDirection === "asc" || savedRarityDirection === "desc") {
            state.rarityDirection = savedRarityDirection;
        }

        const savedOrder = storage.get("exchangeOrder", []);
        const savedPrimarySort = storage.get(
            "primarySort",
            Array.isArray(savedOrder) && savedOrder[0] === "sortByRarity" ? "rarity" : "tier"
        );
        if (savedPrimarySort === "tier" || savedPrimarySort === "rarity") {
            state.primarySort = savedPrimarySort;
        }
    }

    function saveState() {
        storage.set("visibility", state.visibility);
        storage.set("tierDirection", state.tierDirection);
        storage.set("rarityDirection", state.rarityDirection);
        storage.set("primarySort", state.primarySort);
    }

    let applyScheduled = false;
    let applying = false;

    const styleText = `
        [${TOOLBAR_ATTR}] {
            display: inline-flex !important;
            align-items: center !important;
            gap: 6px !important;
            margin-left: 18px !important;
            vertical-align: middle !important;
            white-space: nowrap !important;
        }

        [${TOOLBAR_ATTR}] button {
            appearance: none !important;
            box-sizing: border-box !important;
            min-height: 25px !important;
            padding: 3px 8px !important;
            border: 1px solid rgba(141, 190, 211, 0.58) !important;
            border-radius: 2px !important;
            background: rgba(7, 21, 29, 0.88) !important;
            color: #dcecf2 !important;
            font: inherit !important;
            font-size: 11px !important;
            line-height: 1.2 !important;
            cursor: pointer !important;
            transition: border-color 120ms ease, color 120ms ease, background-color 120ms ease !important;
        }

        [${TOOLBAR_ATTR}] button:hover,
        [${TOOLBAR_ATTR}] button:focus-visible {
            border-color: #f0c86b !important;
            background: rgba(27, 43, 50, 0.96) !important;
            color: #fff4d3 !important;
            outline: none !important;
        }

        [${TOOLBAR_ATTR}] button[data-primary="true"] {
            border-color: rgba(240, 200, 107, 0.82) !important;
            color: #f7d982 !important;
        }

        [${HIDDEN_ATTR}] {
            display: none !important;
        }
    `;

    function ensureStyle() {
        if (document.getElementById(STYLE_ID)) return;
        const style = document.createElement("style");
        style.id = STYLE_ID;
        style.textContent = styleText;
        (document.head || document.documentElement).appendChild(style);
    }

    function textOf(element) {
        return (element?.textContent || "").trim().replace(/\s+/g, " ");
    }

    function findCategoryAnchor(popup) {
        const byAttribute = popup.querySelector(
            `[data-category-link="${GROUP_TITLES.tier10rare}"], .lootbox_reward_group_list1`
        );
        if (byAttribute) return byAttribute;

        return Array.from(popup.querySelectorAll("a, button, span"))
            .find((element) => textOf(element) === "X级或稀有") || null;
    }

    function findLootboxPopup() {
        const popups = Array.from(document.querySelectorAll(".armory__auto--base_popup"));
        for (let index = popups.length - 1; index >= 0; index -= 1) {
            const popup = popups[index];
            const groupCount = popup.querySelectorAll(
                '[data-category-title^="lootbox_reward_group_list"], .AutoDescription_groupTitle'
            ).length;
            if (groupCount >= 3 && findCategoryAnchor(popup)) return popup;
        }
        return null;
    }

    function makeButton(action) {
        const button = document.createElement("button");
        button.type = "button";
        button.setAttribute(CONTROL_ATTR, action);
        button.title = messages.titles[action];
        button.setAttribute("aria-label", messages.titles[action]);
        button.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();

            if (action === "visibility") {
                state.visibility = (state.visibility + 1) % 3;
            } else if (action === "tier") {
                state.primarySort = "tier";
                state.tierDirection = state.tierDirection === "desc" ? "asc" : "desc";
            } else if (action === "rarity") {
                state.primarySort = "rarity";
                state.rarityDirection = state.rarityDirection === "desc" ? "asc" : "desc";
            }

            saveState();
            applyNow();
        });
        return button;
    }

    function ensureToolbar(popup) {
        const anchor = findCategoryAnchor(popup);
        if (!anchor || !anchor.parentElement) return;

        let toolbar = anchor.parentElement.querySelector(`:scope > [${TOOLBAR_ATTR}]`);
        if (!toolbar) {
            toolbar = document.createElement("span");
            toolbar.setAttribute(TOOLBAR_ATTR, "");
            toolbar.appendChild(makeButton("visibility"));
            toolbar.appendChild(makeButton("tier"));
            toolbar.appendChild(makeButton("rarity"));
            anchor.insertAdjacentElement("afterend", toolbar);
        }
    }

    function romanToNumber(text) {
        const match = text.match(/^\s*([IVX]+)/i);
        if (!match) return 0;
        return ROMAN_VALUES[match[1].toUpperCase()] || 0;
    }

    function getCardInfo(row) {
        const card = row.querySelector(".we-card");
        if (!card) return null;

        const levelElement = card.querySelector(".we-vehicle__level");
        const level = romanToNumber(textOf(levelElement));
        const owned = Boolean(
            card.querySelector(".we-card__inventory") ||
            Array.from(card.querySelectorAll("*")).some((element) =>
                OWNED_TEXTS.includes(textOf(element))
            )
        );

        let rarity = 0;
        for (const [name, value] of Object.entries(RARITY_VALUES)) {
            if (card.classList.contains(`we-card__rarity-${name}`)) {
                rarity = value;
                break;
            }
        }

        return {
            card,
            level,
            owned,
            rarity,
            name: textOf(levelElement) || textOf(card),
        };
    }

    function collectGroups(popup) {
        const titleSelector = [
            '[data-category-title^="lootbox_reward_group_list"]',
            ".AutoDescription_groupTitle",
        ].join(", ");
        const titles = Array.from(new Set(popup.querySelectorAll(titleSelector)));
        const groups = [];

        for (const title of titles) {
            const container = title.parentElement;
            if (!container) continue;

            const rows = Array.from(container.children).filter(
                (child) => child !== title && Boolean(child.querySelector(".we-card"))
            );
            if (rows.length > 0) groups.push({ container, rows });
        }

        return groups;
    }

    function compareRows(a, b) {
        const tierSign = state.tierDirection === "asc" ? 1 : -1;
        const raritySign = state.rarityDirection === "asc" ? 1 : -1;
        const keys = state.primarySort === "rarity"
            ? [
                ["rarity", raritySign],
                ["level", tierSign],
            ]
            : [
                ["level", tierSign],
                ["rarity", raritySign],
            ];

        for (const [key, sign] of keys) {
            const difference = (a[key] || 0) - (b[key] || 0);
            if (difference !== 0) return difference * sign;
        }

        return a.rowIndex - b.rowIndex;
    }

    function applyGroup(group) {
        const items = group.rows
            .map((row, rowIndex) => {
                const info = getCardInfo(row);
                return info ? { ...info, row, rowIndex } : null;
            })
            .filter(Boolean);

        for (const item of items) {
            const hide =
                (state.visibility === 1 && item.owned) ||
                (state.visibility === 2 && !item.owned);
            item.row.toggleAttribute(HIDDEN_ATTR, hide);
        }

        const sorted = items.slice().sort(compareRows);
        const currentRows = Array.from(group.container.children).filter((child) =>
            sorted.some((item) => item.row === child)
        );
        const alreadySorted = sorted.every((item, index) => item.row === currentRows[index]);

        if (!alreadySorted) {
            const fragment = document.createDocumentFragment();
            for (const item of sorted) fragment.appendChild(item.row);
            group.container.appendChild(fragment);
        }
    }

    function updateButtons(popup) {
        const toolbar = popup.querySelector(`[${TOOLBAR_ATTR}]`);
        if (!toolbar) return;

        const values = {
            visibility: state.visibility,
            tier: state.tierDirection === "desc" ? 0 : 1,
            rarity: state.rarityDirection === "desc" ? 0 : 1,
        };

        for (const button of toolbar.querySelectorAll(`[${CONTROL_ATTR}]`)) {
            const action = button.getAttribute(CONTROL_ATTR);
            if (!(action in messages.labels)) continue;
            button.textContent = messages.labels[action][values[action]];
            button.title = messages.titles[action];
            button.setAttribute("aria-label", messages.titles[action]);
            button.setAttribute(
                "data-primary",
                (action === "tier" || action === "rarity") && action === state.primarySort
                    ? "true"
                    : "false"
            );
        }
    }

    function applyToPopup(popup) {
        ensureStyle();
        ensureToolbar(popup);
        updateButtons(popup);

        applying = true;
        try {
            for (const group of collectGroups(popup)) applyGroup(group);
        } finally {
            applying = false;
        }
    }

    function applyNow() {
        const popup = findLootboxPopup();
        if (popup) applyToPopup(popup);
    }

    function scheduleApply() {
        if (applyScheduled) return;
        applyScheduled = true;
        window.requestAnimationFrame(() => {
            applyScheduled = false;
            applyNow();
        });
    }

    const observer = new MutationObserver(() => {
        if (!applying) scheduleApply();
    });

    observer.observe(document.documentElement, {
        childList: true,
        subtree: true,
    });

    restoreState();
    scheduleApply();
})();
