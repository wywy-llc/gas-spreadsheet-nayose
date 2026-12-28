# gas-spreadsheet-nayose

Google スプレッドシートの取引先を名寄せする Google Apps Script (GAS) のサンプルです。

1. GAS が会社名・電話番号・住所の表記をそろえ、どれかが一致する組を候補にします。
2. AI (Fixstars Inference Cloud) が、候補を「同じ・別・判断できない」に分け、理由を付けます。
3. 人が承認した組だけを、GAS が 1 行にまとめます。

使い方と計測の結果は、記事「[スプレッドシートの取引先をGASとAIで名寄せする方法](https://wywy.jp/blogs/gas-spreadsheet-nayose)」にあります。

## 使い方

1. 1 行目に「取引先ID・会社名・住所・電話番号」の列がある「取引先」シートを用意します。ほかの列があっても構いません。取引先ID には、1 行ごとに違う値を入れます。
2. 「拡張機能」の「Apps Script」を開き、[Code.gs](Code.gs) の中身を貼って保存します。
3. 「プロジェクトの設定」の「スクリプト プロパティ」に、`FIXSTARS_API_KEY` の名前で API キーを入れます。
4. シートを開き直すと、メニューに「名寄せ」が出ます。1 から順に選びます。

シートの名前・列の名前・モデルは、`Code.gs` の先頭の `CONFIG` で変えられます。

## 見本で試す

架空の取引先 12 行を、次のどちらかの方法で用意できます。

- **コードで作る:** [sample/Sample.gs](sample/Sample.gs) の中身を Apps Script に貼り、`createSampleSheet` を実行します。「取引先」シートができます。
- **CSV を取り込む:** [sample/nayose-sample.csv](sample/nayose-sample.csv) をダウンロードし、Google スプレッドシートの「ファイル」の「インポート」で取り込みます。
  1. 「テキストを数値、日付、数式に変換する」のチェックを外します。外さないと、「001」や電話番号の先頭の 0 が消えます。
  2. 「データをインポート」を押します。
  3. シートの名前がファイル名になるので、「取引先」に直します。

[sample/nayose-sample-video.csv](sample/nayose-sample-video.csv) は、列の名前だけを変えた同じ 12 行です。シートの名前を「顧客一覧」に直し、`CONFIG` の `sourceSheet` と `columns` を合わせて使います。

## 外に送るもの

- AI に送るのは、候補になった行の会社名・住所・電話番号だけです。取引先ID とほかの列は送りません。
- API キーはスクリプト プロパティに置きます。シートを編集できる人は、スクリプトとキーも見られます。

## file

|path|中身|
|-|-|
|`Code.gs`|貼り付けて使うコード|
|`appsscript.json`|権限を、開いているシートと外部への通信に絞る manifest (任意)|
|`sample/Sample.gs`|架空の取引先を作る関数|
|`sample/*.csv`|`Sample.gs` と同じ 12 行の CSV。`Sample.gs` を直したら、CSV も同じ内容に直す|
|`test/`|`Code.gs` と見本の CSV の test|
|`bench/`|モデルの誤り・費用・時間の計測。一覧と結果も置く|

```bash
bun test
FIXSTARS_API_KEY=... bun bench/run.js --model GLM-5.3-Flash-NVFP4 --runs 5
```

## ライセンス

[Apache License 2.0](LICENSE)
