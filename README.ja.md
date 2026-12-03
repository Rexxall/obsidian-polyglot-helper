<p align="right"><a href="README.zh-CN.md">中文</a> · <a href="README.ja.md">日本語</a></p>

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/readme/icon-dark.svg"><img src="assets/readme/icon-light.svg" width="96" height="96" alt="Polyglot Helper のアイコン"></picture></p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/hero-dark.svg">
  <img src="assets/readme/hero-light.svg" width="100%" alt="Polyglot Helper：読んでいる場所で単語を調べ、保存して復習します。「蔵書」の単語カードに読みの「ぞうしょ」、本のコレクションという意味、「Add to word list」ボタンが表示されています。">
</picture>

<p align="center"><a href="https://community.obsidian.md/plugins/polyglot-helper"><b>Obsidian からインストール</b></a> · <a href="https://rexxall.github.io/polyglot-helper/">使い方を見る</a></p>

<img src="assets/readme/demo.webp" width="100%" alt="Kaede Books についての日本語の段落がある Ithaca の日記。編集ビューで「蔵書」を選び、コマンドパレットから「Quick word card」を選ぶと、ぞうしょ、collection of books; (personal) library のカードが出ます。「Add to word list」を押すと、閲覧ビューで「蔵書」に下線が付き、ポインタを重ねると読みと意味、保存元の日記が表示されます。">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/cards-dark.svg">
  <img src="assets/readme/cards-light.svg" width="100%" alt="その場で読み・意味・例文を確認できます。日本語の活用形に対応し、「食べた」を「食べる」として認識します。復習日が来た単語をプラグイン内で復習するか、Anki に送れます。">
</picture>

## 3 ステップで始める

1. 「Settings → Community plugins → Browse」から **Polyglot Helper** をインストールし、有効にします。
2. ノート内の単語を選び、右クリックして **「Quick word card」** を選びます。
3. **「Add to word list」** を押します。保存した単語は復習の対象になり、読むときにも下線で表示されます。

**動作環境** Obsidian <!-- DOCS-SYNC:START min -->1.11.4<!-- DOCS-SYNC:END --> 以降。<!-- DOCS-SYNC:START platform -->デスクトップとモバイルに対応<!-- DOCS-SYNC:END -->しています。**費用** プラグインと辞書は無料で、アカウントは不要です。詳しい単語情報と文中での意味を調べるには、自分の OpenAI 互換 API キーが一つ必要です。初期設定は DeepSeek です。利用料金は選んだサービスから請求されます。単語の検索 1 回につき、短いリクエストを送ります。

うまく動かないときは、[AI アシスタントに貼る確認用プロンプト](docs/troubleshooting.ja.md)をどうぞ。

## AI エージェントから使う

[`skills/polyglot-helper/`](skills/polyglot-helper/) に、エージェントから使えるコマンドとファイル形式をまとめています。
このフォルダーを Claude Code の `~/.claude/skills/` または Codex の `~/.codex/skills/` にコピーしてください。
Obsidian デスクトップ版の「設定 → 一般」でコマンドラインインターフェースを有効にしてください。

## その他

<details>
<summary><b>初回の使い方</b></summary>

1. Polyglot Helper をインストールして有効にします。左のリボンにある本のアイコンを押すと、サイドパネルが開きます。
2. **「Load example」** を押します。デモと明記した短いノートが作られ、検索欄に「postpone」が入ります。このノートはいつでも削除できます。
3. **「Settings → Polyglot Helper → Translation and models」** で AI のキーを一つ選ぶか、新しく作ります。初期設定は DeepSeek です。**「Test」** を押して接続を確認します。
4. **「Look up」** を押します。次からはノート内の単語を選び、同じように調べられます。**「Add to word list」** で保存すると、後で復習できます。

</details>

<details>
<summary><b>機能一覧</b></summary>

- **単語カード：** 単語を選び、「Quick word card (selected word)」を実行します。右クリックメニューからも開けます。単語のそばにカードが開き、読み、短い意味、文中での意味、例文を一つ表示します。
- **英語：** 意味、発音記号、例文、コロケーション、語源、イディオム、スラングを調べられます。設定で有効にすると、医学用語の用法も表示します。Free Dictionary、Cambridge、Merriam-Webster、Urban Dictionary、Etymonline、TheFreeDictionary のイディオム辞典、Tatoeba を並行して検索します。モデルが辞書の記述に沿って、一つの項目にまとめます。
- **日本語：** かなの読み、意味、Jisho と Tatoeba の例文、関連語を表示します。OpenAI、Gemini、Youdao の音声読み上げにも対応しています。
- **クイック翻訳：** 選択した文章を中国語または日本語に翻訳します。
- **ノートから言い方を学ぶ：** 自分の言語で書いたノートで実行すると、AI が日本語または英語で言えるようになりたい表現を 5〜8 個（長いノートでは最大 12 個）選びます。自然な言い方、読み、選んだ理由を一行ずつ付け、元の文に戻れます。チェックしたものは「言い方カード」になり、復習では自分の言葉と元の文を先に見て、口に出してからめくります。
- **フレーズ帳（Phrasebook）：** 保存した表現を一つのタブにまとめます。開くと **Today** で、次に復習する表現を元の文と一緒に大きく表示します。**Shelf** は出典のノートごと、**Tide** は覚えるまでの近さごと、**Topics** は言いたい内容ごとに並べます。検索、編集、削除、手動での追加もここでできます。読みは漢字の上に小さく付きます。
- **Phrases in this note：** 今開いているノートから保存した表現をサイドパネルに表示します。ポインターを合わせると、ノートの元の文が強調されます。パネルの入力欄、またはコマンド **Find a phrase I saved** で、母語でも外国語でも保存済みの表現を探し、Enter でノートに挿入できます。
- **出力先：** サイドパネル、選択範囲、ノートの末尾、新規ノート、指定ファイルから選べます。保存先のパスは言語ごとに設定できます。
- **単語帳：** クリック一つで、単語と出典のノート・文を保存します。同じ単語を再度追加すると、既存の項目に統合します。復習間隔は変更できます。初期設定は 1、3、7、14、30、90、180 日です。ステータスバーに復習が必要な単語数を表示します。
- **複数の意味：** 保存済みの単語を追加するときは、その文を既存の意味に追加するか、新しい意味として保存するかを選べます。新しい意味は個別に復習できます。
- **読んでいるときの表示：** リーディングビューでは、単語帳にある語に下線が付きます。日本語の動詞や形容詞は活用形にも対応しています。たとえば「食べる」を保存すると「食べた」にも下線が付きます。ポインターを合わせると、読みと意味が表示されます。
- **Anki への送信：** AnkiConnect アドオンを通じて、コマンド一つで送れます。新しい単語はデッキにカードとして追加し、変更した単語は既存のカードを更新します。重複は作りません。
- **エクスポート：** Spaced Repetition 用のフラッシュカードノート、または Anki のインポートファイルに書き出せます。各カードには固定の ID と元のノートへのリンクが付きます。再エクスポートしても復習予定を保持し、Anki に再インポートすると同じカードを更新します。
- **キャッシュ：** 同じ検索は 2 回目から費用がかかりません。キャッシュの整理パネルは、このプラグインのキャッシュだけを対象にします。

<table>
<tr>
<td width="50%"><img src="docs/screenshots/first-open.png" alt="AI サービスを設定する前のサイドパネル"><br>設定前のパネルには、不足している設定と、AI 設定やサンプルを開く操作が表示されます。</td>
<td width="50%"><img src="docs/screenshots/ai-settings.png" alt="プロバイダー、キー、エンドポイント、モデルの設定欄と、接続テストの成功表示"><br>プロバイダー、キー、エンドポイント、モデルは別々の欄で設定します。<b>「Test」</b> で問題の内容を確認できます。</td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/learn.png" alt="今日復習する単語が並ぶ「Learn」ページ"><br>保存した単語は、復習日になると「Learn」ページに表示されます。</td>
<td width="50%"><img src="docs/screenshots/review.jpg" alt="復習用のカード"><br>カードを 1 枚ずつ復習し、どのくらい覚えていたかを評価します。</td>
</tr>
</table>

</details>

<details>
<summary><b>必要なものと費用</b></summary>

| 項目 | 内容 |
| --- | --- |
| プラグイン | 無料で、アカウントは不要です。Obsidian <!-- DOCS-SYNC:START min -->1.11.4<!-- DOCS-SYNC:END --> 以降のデスクトップとモバイルで使えます。 |
| AI サービス | OpenAI 互換のキーが一つ必要です。DeepSeek（初期設定）、Qwen（通义千问）、SiliconFlow（硅基流动）、Kimi、Zhipu GLM（智谱）、OpenRouter、OpenAI のプリセットがあります。他の互換エンドポイントも使えます。料金は各サービスの従量課金です。単語の検索 1 回につき、短いリクエストを送ります。**「Test」** にも 1 セントを大きく下回る少額の費用がかかります。SiliconFlow は残高がゼロだと、無料モデルでもリクエストを受け付けません。 |
| 辞書と発音 | 無料の公開ソースはキーなしで使えます。任意で設定できるキーは、Merriam-Webster（類語辞典・医学用語）と、日本語の音声読み上げ用の OpenAI、Gemini、Youdao です。 |

</details>

<details>
<summary><b>AI サービス</b></summary>

**「Settings → Translation and models」** でプロバイダーを選ぶと、エンドポイントとモデルが自動で入力されます。キーは自分で選びます。ベース URL は `/v1` で終わる形式でも使えます。

| プロバイダー | 既定のモデル | キー |
| --- | --- | --- |
| DeepSeek（初期設定） | `deepseek-flash` | [platform.deepseek.com](https://platform.deepseek.com/api_keys) |
| Qwen（通义千问） | `qwen-plus` | [Bailian コンソール](https://bailian.console.aliyun.com/?apiKey=1) |
| SiliconFlow（硅基流动） | `deepseek-ai/DeepSeek-V4.1-Flash` | [cloud.siliconflow.cn](https://cloud.siliconflow.cn/account/ak) |
| Kimi | `kimi-k3` | [platform.kimi.com](https://platform.kimi.com/console/api-keys) |
| Zhipu GLM（智谱） | `glm-5.3` | [bigmodel.cn](https://bigmodel.cn/usercenter/proj-mgmt/apikeys) |
| OpenRouter | `google/gemini-2.5-flash` | [openrouter.ai](https://openrouter.ai/keys) |
| OpenAI | `gpt-4o-mini` | [platform.openai.com](https://platform.openai.com/api-keys) |
| 「Custom」 | 任意の OpenAI 互換エンドポイント | |

**「Test」** は、キーの未設定、キーの拒否（401/403）、残高や利用枠の不足、不明なモデル名、応答のタイムアウト、エンドポイントへの接続失敗を区別します。それぞれの対処方法も表示します。

</details>

<details>
<summary><b>プライバシーとデータ</b></summary>

| データ | 送信先 | 保存先 |
| --- | --- | --- |
| 調べる単語や文 | 有効にした辞書と AI サービス | プラグインフォルダー内の検索キャッシュです。 |
| **ノートから言い方を学ぶ：** ノートの本文 | AI サービス（「Learn to say it」に選んだ設定。未選択なら日本語は「Japanese analysis」、英語は「English analysis」の設定）。「Start」を押したときだけ送信します。選択範囲があればそこだけ、なければ本文を最大 6,000 字送ります。フロントマター、コードブロック、`%%` コメント、リンク先は送りません。本文に出てくる保存済みの表現も、重複を避けるために伝えます。初回は送信前に説明を表示します。 | 保存しません。結果は Obsidian を閉じるまでメモリにだけ残ります。追加した表現は単語帳に入ります。 |
| API キー | そのキーに対応するサービスのみ | この端末の Obsidian のキーチェーン（**「Settings → Keychain」** ）に保存します。`data.json` に残るのは、`deepseek-api-key` などのキー名だけです。同じ名前を使う他のプラグインでも、そのキーを選べます。キーは保管庫と一緒には同期されません。別の端末では、もう一度選んでください。 |
| このパソコンのプログラム（Claude Code、Codex、Antigravity） | サインインしたアカウントで、そのプログラムのサービスへ | **Antigravity（agy）** は、送った文章を含む会話をすべて `~/.gemini/antigravity-cli` に保存します。プラグインは初期設定で、リクエストが終わるたびに agy が出力したその回の ID の会話だけを削除し、ほかの会話には触れません。残したいときは*Delete agy conversations after use*（中国語表示では「用完删除 agy 对话记录」）をオフにしてください。プラグインがプログラムのサインイン情報を読むことはありません。 |
| 単語帳と復習履歴 | 送信しません | プラグインフォルダー内の `data.json` です。 |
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
- スマートフォンでは、音声読み上げや大きな単語帳の処理に時間がかかります。

</details>

不具合の報告は [github.com/Rexxall/obsidian-polyglot-helper/issues](https://github.com/Rexxall/obsidian-polyglot-helper/issues) へどうぞ。各バージョンの変更は [CHANGELOG.md](CHANGELOG.md)、ソースからのビルド方法は [CONTRIBUTING.md](CONTRIBUTING.md) を参照してください。ライセンスは MIT です。
