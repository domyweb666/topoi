# lessons

格式:日期｜哪支 skill｜發生什麼｜下次規則

- 2026-10-31｜domi-windows-control｜路由表指到 `domi-windows-review`,但這台機器裝的 Windows 系列只有 control、diagnose、feel、flow、launch、onboard、usertest、wireframe,沒有 review、core、tokens 三支。這次用 control 的 references(guardrails、axioms)加 iOS review 的歸因順序代打。｜下次先補裝 domi-windows-review / core / tokens 再走審查線;補裝前審查紀錄照這次的格式寫。
- 2026-10-31｜審查線｜瀏覽器 dev 版截圖,內建瀏覽器分頁在背景時 click 與 screenshot 時序會對不上(右鍵選單在下一張截圖才出現、點設定落到卡片)。｜截圖驗證一次只做一個動作再截,或改用 read_page / DOM 探針,不靠截圖時序。
- 2026-10-31｜審查線｜專案沒有核心動作卡(閘門 1 沒過),審查只能拿 CLAUDE.md §0、§6 當基準。｜要走設計線之前先補 `01-核心動作卡.md`;主任務 app、存在感上限「安靜」可以從 CLAUDE.md 直接抄。
- 2026-10-31｜審查線(第二次)｜設計稿階段多米說「整條標題列可拖」,實作後整列 row-resize 又回到第三輪他自己嫌過的「鼠標怪」;Agent 在設計稿沒把「游標預告 vs 點擊結果」當成一條檢查項。｜設計稿裡任何「同一塊同時能點又能拖」的元件,先畫游標分段,再給多米選。
- 2026-10-31｜審查線(第二次)｜hover 才出現的 signifier(拖桿握把、拉線把手)連續兩輪都在審查時才被抓,設計階段沒人問「觸控怎麼辦」。｜設計稿每個 hover-only 元素旁標一行「觸控/鍵盤的路:___」,空白就不出稿。
- 2026-10-31｜審查線(第三次,全局)｜domi-windows-review 裝好了但 Skill 工具同一個 session 認不得,直接讀 SKILL.md 照走可行。｜新裝的 skill 要新 session 才進清單;舊 session 直接 cat SKILL.md。
- 2026-10-31｜審查線(第三次)｜Tab 順序用「按一下 Tab、JS 記 activeElement」交錯 12 次一次量完,比截圖可靠;右鍵選單、設定分頁用 find 拿 ref 再點,不靠座標。｜鍵盤與選單類的審查一律走 DOM 探針,截圖只留給版面。
- 2026-10-31｜審查線(第三次)｜第一次審查的 19 條裡 7 條沒動、5 條部分,其中三條(對比主題、字級、版本紀錄)連續兩次被列出。｜第四次審查前先清這三條,不然審查紀錄會一直重複同一段。
- 2026-11-01｜審查線(第四次,外觀)｜原始碼統計會把被 theme-apple 蓋掉的值也算進去,數字偏高;改用 DOM 探針收 getComputedStyle 才看得出實際畫面。另外 inline style 是 theme-apple 疊加層蓋不到的死角,換外觀時漏掉的地方幾乎都在 inline style。｜外觀一致性審查一律先跑 computed style 探針;換主題前先 grep `style={{` 裡的 color / fontSize。
- 2026-11-01｜審查線(第四次)｜第三次 lessons 說「第四次審查前先清字級、對比主題、版本紀錄」,這次三條都還沒清,字級又列了一次。｜下次審查開場先問多米要不要先修再審,不然紀錄繼續重複。
- 2026-11-01｜tokens｜沒有線框和互動參數表,直接從既有程式抄值當暫定版可行;字級分類靠「選擇器 + 行號例外表」,色碼分類靠「屬性(字/底/線)+ 亮度分組」,手動只剩 5 處。行號例外表要在跑之前確認別的會話沒動過那些 CSS。｜既有專案做 tokens:先 dump「值｜屬性｜選擇器」清單再寫對應表;跑完一定要做「用到但沒定義的變數」掃描,打錯代號名瀏覽器不會報錯。
