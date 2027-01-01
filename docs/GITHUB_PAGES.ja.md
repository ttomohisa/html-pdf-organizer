# GitHub Pages公開ガイド

このガイドでは、完全内包版のPDF OrganizerをGitHub Actionsで生成し、GitHub Pagesへ自動公開する手順を説明します。

[English guide](GITHUB_PAGES.md)

想定する公開URL：

```text
https://ttomohisa.github.io/html-pdf-organizer/
```

## 1. リポジトリを作成する

GitHubで次のリポジトリを作成します。

- Owner: `ttomohisa`
- Repository name: `html-pdf-organizer`
- Visibility: Public
- Default branch: `main`

`README.md`、`src`、`.github` などをリポジトリ直下に配置します。フォークして公開する場合は、そのリポジトリのPages URLを使用します。

## 2. GitHub Pagesを有効にする

1. GitHubのリポジトリを開きます。
2. **Settings** を開きます。
3. 左メニューから **Pages** を開きます。
4. **Build and deployment** の **Source** で **GitHub Actions** を選択します。

ブランチの `/root` や `/docs` を選択する方式ではありません。生成済みの `dist` をActionsの成果物として公開します。

## 3. 初回デプロイを実行する

次のどちらかで開始できます。

- Pull Requestを `main` にマージする
- 同じ内容を再公開する場合は **Actions → Deploy GitHub Pages → Run workflow** で `main` を選択する

ワークフローでは次の処理が行われます。

1. リポジトリをチェックアウト
2. `versions.json` で固定した依存パッケージをキャッシュまたはnpmから取得
3. `build-offline.ps1` で `dist/index.html` を生成
4. 外部ランタイム参照と未置換文字列を検査し、Node.jsの回帰テストで生成したHTMLとコミット済みの `pdf-organizer.html` が同等であることを確認
5. `dist` をGitHub Pages用成果物としてアップロード
6. `github-pages` 環境へデプロイ

## 4. 公開を確認する

Actionsの実行が成功すると、デプロイジョブに公開URLが表示されます。

```text
https://ttomohisa.github.io/html-pdf-organizer/
```

公開直後は反映に少し時間がかかることがあります。ブラウザのキャッシュが残る場合は、再読み込みまたはプライベートウィンドウで確認してください。

## 更新の流れ

1. 作業ブランチで `src/index.template.html` などの対象ファイルを編集します。リリース時は `app.config.json` を未使用のバージョンに上げ、テンプレートのバージョン表示と `CHANGELOG.md` も更新します。
2. PowerShellで `./build-offline.ps1`（Windowsでは `build-offline.bat` でも可）を実行します。リポジトリ直下で `Copy-Item dist/index.html pdf-organizer.html -Force` を実行し、続けて `node --test` を実行します（CIはNode.js 24）。
3. 再生成したルートの `pdf-organizer.html` をソース変更と一緒にコミットし、Pull Requestを作成します。`dist/index.html` 自体はコミットしません。**Build offline HTML** がビルドと検査を行います。同じリポジトリからのPull Requestは、認証情報が設定されていればCloudflareプレビューでも確認できます。
4. Pull Requestを `main` にマージすると、**Deploy GitHub Pages** がサイトを公開します。別の **Release after merge** はマージコミットをビルド・検査し、そのコミットに `v<バージョン>` タグを作成して、GitHub Releaseに `pdf-organizer.html` を添付します。既存タグは上書きしません。Pagesの手動再公開だけではタグもReleaseも作成されません。

## デモ版のプライバシー

GitHub Pages版は、ページを開くためにGitHubのサーバーからHTMLを取得します。その後、ユーザーが追加したPDFはブラウザ内で処理され、アプリのコードから外部へアップロードされません。

オフラインで使う場合は、リリースからダウンロードした `pdf-organizer.html` またはローカルビルドで生成した `dist/index.html` を開きます。

## トラブルシューティング

### PagesのURLが404になる

- **Settings → Pages → Source** が **GitHub Actions** になっているか確認します。
- Actionsの **Deploy GitHub Pages** が成功しているか確認します。
- 公開URLはデプロイジョブの表示を確認します。フォークやリポジトリ名の変更によりURLが変わる場合があります。

### ワークフローにPages権限のエラーが出る

- `.github/workflows/deploy-pages.yml` がリポジトリに含まれているか確認します。
- リポジトリのActionsが無効化されていないか確認します。
- Organization配下の場合は、OrganizationのActions・Pagesポリシーも確認します。

### デプロイだけ再実行したい

デプロイジョブだけが失敗した場合は **Re-run failed jobs** で、検査済みのビルドを使って再公開できます。Pages用の成果物は実行回ごとに別名で作成します。ビルド成果物の保存期間（1日）が過ぎた場合は **Re-run all jobs** でビルドからやり直してください。

### ビルド時にnpm取得で失敗する

一時的な通信障害の可能性があります。Actions画面から再実行してください。依存バージョンを変更した直後の場合は、`versions.json` のパッケージ名・バージョン・パスがnpmパッケージの構造と一致しているか確認します。

### リポジトリ名を変更した

README内の以下を新しいURLへ変更します。

- デモURL
- GitHub Pagesバッジ
- Actionsワークフローへのリンク

ユーザーサイト形式のリポジトリ名 `ttomohisa.github.io` を使う場合、公開URLは `https://ttomohisa.github.io/` になります。
