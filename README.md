# RiddleTools

GitHub PagesでホストされるNext.jsサイトです。

## 特徴

- **Next.js 15** - App Routerを使用
- **TypeScript** - 型安全性を確保
- **Tailwind CSS** - モダンなスタイリング
- **静的エクスポート** - GitHub Pages対応
- **自動デプロイ** - GitHub Actionsで自動化

## マインスイーパー

トップページの「ゲーム」から遊べます。盤面は4×4〜8×8で、表示された数字と確定済みの旗を手がかりに、すべての安全なマスを開くとクリアです。安全と確定していないマスを開いたり、地雷と確定していないマスに旗を立てようとしたりすると、盤面を変えずにミスが1回増えます。

開いた数字をダブルクリック（キーボードでは Enter）すると、その数字と周囲の旗だけで確定するマスをまとめて開くか、旗を立てます。

「ヒント」を押すと次の一手がハイライトされ、もう一度押すとそのマスを開くか、旗を立てます。表示と実行はどちらもヒント回数に加算されます。

「追加オプション」で「？マス」を選んでから「新しい盤面」を押すと、指定の難易度で全地雷を特定できるようにしながら、なるべく多くの数字を「？」にします。「？」は数字が見えない安全マスで、最初から表示される場合と、開いてから現れる場合があります。

「行列」では、一部の行・列に、地雷の数（数）、連続する地雷の塊の数（ブロック）、または最も長い塊の長さ（最大長）を表示できます。数字を表示する本数は、行・列それぞれ一辺の半分から±1本です。一辺が奇数なら、半分を切り捨てて−1〜＋2本です（5×5ならそれぞれ1〜4本）。盤面内の数字と同様に、難易度とヒントではそれぞれ手がかり1つとして数えます。行・列の数字をダブルクリック（キーボードでは Enter）し、その数字と開封済みマス・旗だけで配置が一通りに決まる場合、その行・列の地雷に旗を立て、安全なマスを開きます。

- **簡単**：数字2マス以下で次の一手を確定できます。
- **普通**：数字3マス以下で次の一手を確定でき、3マスが必要な局面を含みます。
- **難しい**：開いている数字すべてを使えば次の一手を確定でき、4マス以上が必要な局面を含みます。

## 開発環境

開発サーバーを起動：

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

[http://localhost:3000](http://localhost:3000) でサイトを確認できます。

`src/app/page.tsx`を編集してページを変更できます。

## ビルド

静的ファイルを生成：

```bash
npm run build
```

ビルドされたファイルは`out`ディレクトリに出力されます。

## デプロイ

このプロジェクトはGitHub Actionsを使用してGitHub Pagesに自動デプロイされます。

### セットアップ手順

1. GitHubリポジトリを作成
2. コードをプッシュ
3. リポジトリの Settings > Pages で Source を "GitHub Actions" に設定
4. mainブランチにプッシュすると自動的にデプロイされます

## 技術スタック

- [Next.js](https://nextjs.org/) - Reactフレームワーク
- [TypeScript](https://www.typescriptlang.org/) - 型安全性
- [Tailwind CSS](https://tailwindcss.com/) - CSSフレームワーク
- [GitHub Pages](https://pages.github.com/) - ホスティング

## 参考リンク

- [ページの基本構成](docs/page-structure.md)
- [Next.js Documentation](https://nextjs.org/docs)
- [GitHub Pages Documentation](https://docs.github.com/pages)
- [Tailwind CSS Documentation](https://tailwindcss.com/docs)
