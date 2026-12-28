<p align="right"><a href="README.md">English</a> · <a href="README.zh-CN.md">中文</a></p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/hero-dark.png">
  <img src="assets/readme/hero-light.png" width="100%" alt="Polyglot Helper：日本語のノートが刷られた切手。「駅前」を選んで単語カードが開き、読みの「えきまえ」、意味の in front of a station、「Add to word list」ボタンが見えます。切手の角には青い消印。">
</picture>

<p align="center"><a href="https://community.obsidian.md/plugins/polyglot-helper"><b>Obsidian からインストール</b></a> · <a href="https://rexxall.github.io/polyglot-helper/">使い方を見る</a></p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/demo-dark.svg">
  <img src="assets/readme/demo-light.svg" width="100%" alt="Polyglot Helper の 3 ステップ。日本語のノートで「駅前」を選ぶと、読みと意味、「Add to word list」が出ます。フレーズ帳を開くと今日復習する表現が並び、先頭の一つが読みと元の文付きで大きく表示されます。最後は timetable の発音記号と意味まで表示した復習カードです。">
</picture>

## 3 ステップで始める

1. 「Settings → Community plugins → Browse」から **Polyglot Helper** をインストールし、有効にします。
2. ノート内の単語を選び、右クリックして **「Quick word card」** を選びます。
3. **「Add to word list」** を押します。保存した単語は復習の対象になり、読むときにも下線で表示されます。

**動作環境** Obsidian <!-- DOCS-SYNC:START min -->1.11.4<!-- DOCS-SYNC:END --> 以降。<!-- DOCS-SYNC:START platform -->デスクトップとモバイルに対応<!-- DOCS-SYNC:END -->しています。**費用** プラグインと辞書は無料で、アカウントは不要です。詳しい単語情報、文中での意味、「Learn to say it」には自分の AI サービスを使います。OpenAI、Anthropic、Gemini、DeepSeek などの API キーなら、料金はそのサービスから従量で請求されます（単語の検索 1 回は短いリクエスト一つです）。パソコンでサインイン済みの Claude Code、Codex、Antigravity も使えます。

## その他

<details>
<summary><b>AI エージェントから使う</b></summary>

[`skills/polyglot-helper/`](skills/polyglot-helper/) に、エージェントから使えるコマンドとファイル形式をまとめています。
このフォルダーを Claude Code の `~/.claude/skills/` または Codex の `~/.codex/skills/` にコピーしてください。
Obsidian デスクトップ版の「設定 → 一般」でコマンドラインインターフェースを有効にしてください。

</details>

<details>
<summary><b>うまく動かないときは</b></summary>

うまく動かないときは、[AI アシスタントに貼る確認用プロンプト](docs/troubleshooting.ja.md)をどうぞ。

</details>

<details>
<summary><b>初回の使い方</b></summary>

1. Polyglot Helper をインストールして有効にします。左のリボンにある本のアイコンを押すと、サイドパネルが開きます。
2. **「See an example」** を押します。デモと明記した短いノートが作られ、検索欄に「postpone」が入ります。このノートはいつでも削除できます。
3. **「Settings → Polyglot Helper → Translation and models」** でプロバイダーを選び、Obsidian のキーチェーンからキーを選んで、**「Check」** を押します。
4. **「Look up」** を押します。次からはノート内の単語を選び、同じように調べられます。**「Add to word list」** で保存すると、後で復習できます。

</details>

<details>
<summary><b>機能一覧</b></summary>

- **単語カード：** 単語を選び、**「Quick word card」** を実行します。右クリックメニューからも開けます。単語のそばにカードが開き、読み、短い意味、文中での意味、例文を一つ表示します。
- **英語：** 意味、発音記号、例文、コロケーション、語源、イディオム、スラングを調べられます。設定で有効にすると、医学用語の用法も表示します。Free Dictionary、Cambridge、Merriam-Webster、Urban Dictionary、Etymonline、TheFreeDictionary のイディオム辞典、Tatoeba を並行して検索します。モデルが辞書の記述に沿って、一つの項目にまとめます。
- **日本語：** かなの読み、意味、Jisho と Tatoeba の例文、関連語を表示します。OpenAI、Gemini、Youdao の音声読み上げにも対応しています。
- **サイドパネルのボタンは一つ：** 単語や決まった言い回しは辞書で調べ、文は中国語に翻訳します。どちらになるかは押す前にボタンに表示され、横の **「Translate instead」**／**「Look up instead」** で切り替えられます。
- **クイック翻訳：** 選択した文章を中国語または日本語に翻訳します。
- **完全な項目の説明言語：** 新しくインストールした場合、意味・例文の訳・使い分けの説明は画面の言語に合わせます（中国語の Obsidian なら中国語、それ以外は英語）。以前から使っている場合は中国語のままです。**「Translation and models」→「Explain full entries in」** で変えられます。
- **ノートから言い方を学ぶ：** 自分の言語で書いたノートで実行すると、AI が日本語または英語で言えるようになりたい表現を 5〜8 個（長いノートでは最大 12 個）選びます。自然な言い方、読み、選んだ理由を一行ずつ付け、元の文に戻れます。チェックしたものは「言い方カード」になり、復習では自分の言葉と元の文を先に見て、口に出してからめくります。
- **フレーズ帳（Phrasebook）：** 保存した表現を一つのタブにまとめます。開くと **Today** で、次に復習する表現を元の文と一緒に大きく表示します。ウィンドウが広いときは、右側に意味、元の文、出典も表示します。**Shelf** は出典のノートごと、**Tide** は覚えるまでの近さごと、**Topics** は言いたい内容ごとに並べます。検索、編集、削除、手動での追加もここでできます。読みは漢字の上に小さく付きます。
- **Phrases in this note：** 今開いているノートから保存した表現をサイドパネルに表示します。ポインターを合わせると、ノートの元の文が強調されます。パネルの入力欄、またはコマンド **Find a phrase I saved** で、母語でも外国語でも保存済みの表現を探し、Enter でノートに挿入できます。
- **出力先：** サイドパネル、選択範囲、ノートの末尾、新規ノート、指定ファイルから選べます。保存先のパスは言語ごとに設定できます。
- **単語帳：** クリック一つで、単語と出典のノート・文を保存します。同じ単語を再度追加すると、既存の項目に統合します。復習間隔は変更できます。初期設定は 1、3、7、14、30、90、180 日です。ステータスバーに復習が必要な単語数を表示します。
- **複数の意味：** 保存済みの単語を追加するときは、その文を既存の意味に追加するか、新しい意味として保存するかを選べます。新しい意味は個別に復習できます。
- **文の中で復習：** **「Review card face」** を *Sentence* にすると、単語カードは保存した元の文の中で単語に印を付け、その文での意味を問います。文が複数あれば復習のたびに次の文を使い、文のない単語は単語のまま表示します。
- **読んでいるときの表示：** リーディングビューでは、単語帳にある語に下線が付きます。日本語の動詞や形容詞は活用形にも対応しています。たとえば「食べる」を保存すると「食べた」にも下線が付きます。ポインターを合わせると、読みと意味が表示されます。
- **Anki への送信：** AnkiConnect アドオンを通じて、コマンド一つで送れます。新しい単語はデッキにカードとして追加し、変更した単語は既存のカードを更新します。重複は作りません。
- **エクスポート：** Spaced Repetition 用のフラッシュカードノート、または Anki のインポートファイルに書き出せます。各カードには固定の ID と元のノートへのリンクが付きます。再エクスポートしても復習予定を保持し、Anki に再インポートすると同じカードを更新します。このプラグインが書き出したものではない同名のファイルがあるときは、置き換える前に確認します。
- **キャッシュ：** 同じ検索は 2 回目から費用がかかりません。キャッシュの整理パネルは、このプラグインのキャッシュだけを対象にします。

<table>
<tr>
<td width="50%"><img src="docs/screenshots/first-open.png" alt="AI サービスを設定する前のサイドパネル"><br>設定前のパネルには、不足している設定と、AI 設定やサンプルを開く操作が表示されます。</td>
<td width="50%"><img src="docs/screenshots/ai-settings.png" alt="AI 設定の一つ。プロバイダーは OpenAI、キーは未選択で、Link と Check のボタン、モデルは gpt-6-luna"><br>プロバイダー、キーチェーンのキー、モデルを選びます。<b>「Check」</b> でキーを確かめられます。</td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/learn.png" alt="「Learn」ページ。今日の復習 10 件、「Learn to say it from this note」、今日復習する単語"><br>「Learn」ページには、今日復習する単語と、開いているノートから言い方を学ぶ入口があります。</td>
<td width="50%"><img src="docs/screenshots/review.jpg" alt="めくった後の言い方カード。中国語の元の文の空欄に「転入届を出す」が入り、読み、そう言う理由、Forgot・Unsure・Knew it のボタン"><br>言い方カードは、自分で書いた文を先に見せ、めくると空欄に外国語の言い方が入ります。覚えていた程度を評価します。</td>
</tr>
</table>

</details>

<details>
<summary><b>必要なものと費用</b></summary>

| 項目 | 内容 |
| --- | --- |
| プラグイン | 無料で、アカウントは不要です。Obsidian <!-- DOCS-SYNC:START min -->1.11.4<!-- DOCS-SYNC:END --> 以降のデスクトップとモバイルで使えます。 |
| AI サービス | OpenAI、Anthropic、Gemini、DeepSeek、OpenRouter、Qwen（通义千问）、Kimi、Zhipu GLM（智谱）、SiliconFlow（硅基流动）、または OpenAI 互換サーバーのキーが一つ必要です。料金は各サービスの従量課金で、単語の検索 1 回は短いリクエスト一つです。キーなしなら、Ollama と LM Studio、またはこのパソコンでサインイン済みの Claude Code、Codex、Antigravity（デスクトップのみ）が使えます。SiliconFlow は残高がゼロだと、無料モデルでもリクエストを受け付けません。 |
| 辞書と発音 | 無料の公開ソースはキーなしで使えます。任意で設定できるキーは、Merriam-Webster（類語辞典・医学用語）と、日本語の音声読み上げ用の OpenAI、Gemini、Youdao です。 |

</details>

<details>
<summary><b>AI サービス</b></summary>

AI の設定一つは、プロバイダー、Obsidian のキーチェーン（**「Settings → Keychain」**）のキー、モデルの三つでできています。キーは `openai-api-key` のような共通の名前で保存するので、一度保存すれば同じ名前を使うプラグインすべてで使えます。新しい設定の初期値は OpenAI の `gpt-6-luna` です。**「Translation and models」** では、クイック翻訳、英語の分析、日本語の分析、「Learn to say it」がそれぞれどの設定を使うかも選べます。

| プロバイダー | おすすめのモデル | キー |
| --- | --- | --- |
| OpenAI | `gpt-6-luna`、`gpt-6.1-terra`、`gpt-6.2-sol` | [platform.openai.com](https://platform.openai.com/api-keys) |
| Anthropic（Claude） | `claude-haiku-5-5`、`claude-sonnet-5-6`、`claude-opus-5-6` | [platform.claude.com](https://platform.claude.com/settings/keys) |
| Google Gemini | `gemini-3.5-flash-lite`、`gemini-3.8-flash` | [aistudio.google.com](https://aistudio.google.com/apikey) |
| DeepSeek | `deepseek-flash` | [platform.deepseek.com](https://platform.deepseek.com/api_keys) |
| OpenRouter | サービス側の一覧から選ぶ | [openrouter.ai](https://openrouter.ai/keys) |
| Qwen（通义千问） | `qwen-plus` | [Bailian コンソール](https://bailian.console.aliyun.com/?apiKey=1) |
| Kimi（Moonshot） | サービス側の一覧から選ぶ | [platform.moonshot.cn](https://platform.moonshot.cn/console/api-keys) |
| Zhipu GLM（智谱） | `glm-5.3-flash`、`glm-5.3` | [open.bigmodel.cn](https://open.bigmodel.cn/usercenter/apikeys) |
| SiliconFlow（硅基流动） | `deepseek-ai/DeepSeek-V4.1-Flash` | [cloud.siliconflow.cn](https://cloud.siliconflow.cn/account/ak) |
| Ollama、LM Studio | 手元のモデル | キー不要 |
| このパソコンの Claude Code、Codex、Antigravity（agy） | 各プログラムのモデル | キー不要。デスクトップのみで、自分のサインインで動きます |
| その他（OpenAI 互換） | 任意 | 自分のサーバーのキー |

**「Check」** はキーが使えるかを確かめ、使えるモデルの一覧と、サービスが公開していれば残高も表示します。**「Advanced」** ではプロキシや自前のサーバーのアドレスを指定できます。分析に失敗したときは、どのサービスで何が起きたか（キー未選択、キーの拒否、利用枠の不足、モデルが見つからない、タイムアウト、オフライン）を通知で示します。スマートフォンでは、「Learn to say it」に選んだのがパソコンのプログラムなら、分析用の設定で代わりに動きます。

</details>

<details>
<summary><b>プライバシーとデータ</b></summary>

| データ | 送信先 | 保存先 |
| --- | --- | --- |
| 調べる単語や文 | 有効にした辞書と AI サービス。単語カードでは、その単語を含む一文も AI サービスに送ります（コメントは除く） | プラグインフォルダー内の検索キャッシュです。 |
| **ノートから言い方を学ぶ：** ノートの本文 | AI サービス（「Learn to say it」に選んだ設定。未選択なら日本語は「Japanese analysis」、英語は「English analysis」の設定）。このコマンドを実行したときだけ送信し、ノートを開いただけでは送りません。選択範囲があればそこだけ、なければ本文を、どちらも最大 6,000 字送ります。フロントマター、コードブロック、コメント（`%%` と `<!-- -->`）、リンク先は送りません。本文に出てくる保存済みの表現も、重複を避けるために伝えます。サービスごとに初回は、何をどこへ送るかを表示し、「Start」を押すまで送りません。サービスが変わったとき（スマホでパソコンのプログラムが使えず、別のサービスになる場合も含む）は、もう一度確認します。 | 保存しません。結果は Obsidian を閉じるまでメモリにだけ残ります。追加した表現は単語帳に入ります。 |
| API キー | そのキーに対応するサービスのみ | この端末の Obsidian のキーチェーン（**「Settings → Keychain」** ）に保存します。`data.json` に残るのは、`deepseek-api-key` などのキー名だけです。同じ名前を使う他のプラグインでも、そのキーを選べます。キーは保管庫と一緒には同期されません。別の端末では、もう一度選んでください。 |
| このパソコンのプログラム（Claude Code、Codex、Antigravity） | サインインしたアカウントで、そのプログラムのサービスへ | **Antigravity（agy）** は、送った文章を含む会話をすべて `~/.gemini/antigravity-cli` に保存します。プラグインは初期設定で、リクエストが終わるたびに agy が出力したその回の ID の会話だけを削除し、ほかの会話には触れません。残したいときは*Delete agy conversations after use*（中国語表示では「用完删除 agy 对话记录」）をオフにしてください。プラグインがプログラムのサインイン情報を読むことはありません。 |
| 単語帳と復習履歴 | 自動では送信しません。フレーズ帳の「Topics」で「Group them」を押すと、そのたびに、保存した表現と意味をそこに表示された AI サービスへ送ります | プラグインフォルダー内の `data.json` です。1.12.0 以前の単語帳を移すときは、先に同じ場所へ `old-word-list-backup-<日付>.json` として控えを保存します。この端末では、保管庫の外にある Obsidian 自身の保存領域（IndexedDB）にも写しを置き、同期ツールが落とした単語を戻すのに使います。 |
| デバッグログ | 送信しません | デバッグモードが有効なときだけ書き込みます。キーや検索した文章は含めません。 |

**ネットワーク通信：** 有効にした項目に応じて、AI サービス、dictionaryapi.dev、Cambridge Dictionary、Etymonline、Merriam-Webster（自分のキーを使用）、Jisho、Tatoeba、YourDictionary、WordHippo、The Free Dictionary のイディオム辞典、非公式の Urban Dictionary API に検索リクエストを送ります。音声読み上げには、選んだ OpenAI、Gemini、Youdao のサービスを使います。**「Send word list to Anki」** は、このコンピューターの AnkiConnect（`127.0.0.1:8765`）にだけ接続します。プラグイン独自のアカウントやサーバーはありません。

</details>

<details>
<summary><b>手動インストール・リリースの検証・1.5 からの更新</b></summary>

[最新リリース](https://github.com/Rexxall/obsidian-polyglot-helper/releases/latest)から `main.js`、`manifest.json`、`styles.css` をダウンロードし、`<your vault>/.obsidian/plugins/polyglot-helper/` に置きます。次に **「Settings → Community plugins」** で **Polyglot Helper** を有効にします。通常は **「Settings → Community plugins → Browse」** からインストールできます。ここは手動で入れる場合の手順です。

1.9.1 以降は、リリース用ワークフローで 3 つの配布ファイルに署名付きのビルド来歴証明を付けています。ダウンロードしたファイルは、`gh attestation verify main.js --repo Rexxall/obsidian-polyglot-helper` で検証できます。

**1.5 以前からの更新：** プラグイン ID が `obsidian-polyglot-helper` から `polyglot-helper` に変わりました。旧版を無効にしてから、新版を有効にしてください。同じペインを登録するため、両方を同時に動かさないでください。新版は初回起動時に、旧版の設定、API キー、両言語の単語帳と復習履歴をコピーします。旧版のフォルダーはそのまま残ります。検索キャッシュは引き継ぎません。ホットキーは設定し直してください。

</details>

<details>
<summary><b>既知の制限</b></summary>

- Cambridge、Etymonline、イディオム辞典など、一部の情報源は API ではなくウェブページです。サイトの構成が変わると、その項目は空になることがあります。
- 単語情報の品質は、選んだモデルに左右されます。珍しい単語は辞書でも確認してください。
- **複数の端末：** 各端末で追加、変更、復習、削除した単語は、`data.json` が同期されたときに統合されます。すべての端末でプラグインを更新してください。1.14.2 以前のままの端末があると、ほかの端末の単語が消えたり、削除した単語が戻ったりすることがあります。その他の設定は統合されず、最後に保存した端末のものが残ります。`data.json` が壊れて読めないときは、上書きする前にプラグインフォルダーへ `data-unreadable-<日付>.json` として写しを残します。
- スマートフォンでは、音声読み上げや大きな単語帳の処理に時間がかかります。

</details>

不具合の報告は [github.com/Rexxall/obsidian-polyglot-helper/issues](https://github.com/Rexxall/obsidian-polyglot-helper/issues) へどうぞ。各バージョンの変更は [CHANGELOG.md](CHANGELOG.md)、ソースからのビルド方法は [CONTRIBUTING.md](.github/CONTRIBUTING.md) を参照してください。ライセンスは MIT です。
