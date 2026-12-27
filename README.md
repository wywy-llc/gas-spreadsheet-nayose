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
試すだけなら、[sample/Sample.gs](sample/Sample.gs) の `createSampleSheet` で架空の取引先を作れます。

## 外に送るもの

- AI に送るのは、候補になった行の会社名・住所・電話番号だけです。取引先ID とほかの列は送りません。
- API キーはスクリプト プロパティに置きます。シートを編集できる人は、スクリプトとキーも見られます。

## file

|path|中身|
|-|-|
|`Code.gs`|貼り付けて使うコード|
|`appsscript.json`|権限を、開いているシートと外部への通信に絞る manifest (任意)|
|`sample/Sample.gs`|架空の取引先を作る関数|
|`test/`|`Code.gs` の test|
|`bench/`|モデルの誤り・費用・時間の計測。一覧と結果も置く|

```bash
bun test
FIXSTARS_API_KEY=... bun bench/run.js --model GLM-5.3-Flash-NVFP4 --runs 5
```

## ライセンス

[Apache License 2.0](LICENSE)
