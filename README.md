# 時環 | Tokiwa

ローカル保存で使えるモバイル向けカウントダウンアプリです。UIは「時環」の名前に合わせ、静かな和の時間リングを基調にしています。

## 機能

- 時間を指定してカウントダウンを開始し、終了予定時刻を確認できます。
- Tokiwa の設定は時間指定フローに統一されています。
- 時間指定モードは円形ダイヤルで操作できます。キーボードとボタン操作にも対応します。ダイヤル1周は1時間で、長時間では刻み幅が自動で大きくなります。
- 実行中タイマーは1つだけで、終了時刻をローカルに保存します。
- 対応ブラウザでは、タイマー実行中だけ画面スリープ抑止を試みます。
- インストール可能な PWA です。初回読み込み後はオフラインでもアプリ画面を開けます。

## 通知の制限

v1 で確実に使える通知は、アプリを開いている間のアプリ内完了表示です。ブラウザやOSのシステム通知は補助機能であり、ブラウザ対応、通知許可、サービスワーカー状態、OS設定、アプリが動作している状態などに依存します。バックエンドや Web Push を追加しない限り、アプリを閉じた後のシステム通知は保証されません。なお、バックエンドと Web Push は v1 の対象外です。

## 画面スリープ抑止の制限

タイマー実行中は Screen Wake Lock API を使って、画面が自動スリープしないようベストエフォートで試みます。この抑止はタイマー停止、完了、アプリ終了時に解除されます。

iOS Safari や iOS のホーム画面追加 PWA では、ブラウザやOSの対応状況により画面スリープ抑止が使えない場合があります。その場合はアプリ内に制限を表示し、実際の挙動は端末の自動ロック設定に依存します。

## GitHub Actions から Vercel へデプロイ

`.github/workflows/vercel.yml` で Vercel CLI を使ったデプロイを行います。

- `main` への push: Production デプロイ
- Pull Request: Preview デプロイ

GitHub リポジトリの **Settings → Secrets and variables → Actions** に以下を登録してください。

- `VERCEL_TOKEN`
- `VERCEL_ORG_ID`
- `VERCEL_PROJECT_ID`

Vercel CLI でプロジェクトをリンク済みの場合、`VERCEL_ORG_ID` と `VERCEL_PROJECT_ID` は `.vercel/project.json` から確認できます。トークンは Vercel の Account Settings から発行します。

## 開発

```bash
npm install
npm run dev
npm run build
npm test
npm run preview -- --host 127.0.0.1
npm run test:e2e
```

PWA とオフライン動作の確認には、本番ビルドとプレビュー環境での検証が必要です。開発サーバー上のサービスワーカー動作だけでは十分な確認になりません。
