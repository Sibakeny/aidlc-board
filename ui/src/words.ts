// AI-DLC's phases and stages in the page's words. A name that is not here is shown as it is.
export const PHASES: Record<string, string> = {
  initialization: '準備',
  ideation: '構想',
  inception: '要件と設計',
  construction: '作る',
  operation: '運用',
}

export const STAGES: Record<string, string> = {
  'workspace-scaffold': '作業場所の用意',
  'workspace-detection': '今あるものの確認',
  'state-init': '記録の用意',
  'intent-capture': 'やりたいことの聞き取り',
  'market-research': '市場の調査',
  feasibility: 'できるかどうかと制約',
  'scope-definition': '範囲を決める',
  'team-formation': 'チームを組む',
  'rough-mockups': 'ざっくりした画面案',
  'approval-handoff': '承認と引きつぎ',
  'reverse-engineering': '今あるコードを読み解く',
  'practices-discovery': 'チームのやり方の確認',
  'requirements-analysis': '要件の整理',
  'user-stories': 'ユーザーストーリー',
  'refined-mockups': 'くわしい画面案',
  'domain-design': '全体の設計',
  'units-generation': '作業の単位に分ける',
  'contract-design': 'つなぎ目の設計',
  'delivery-planning': '進め方の計画',
  'functional-design': '機能の設計',
  'nfr-requirements': '品質の要件',
  'nfr-design': '品質の設計',
  'infrastructure-design': 'インフラの設計',
  'code-generation': 'コードを書く',
  'build-and-test': 'ビルドとテスト',
  'ci-pipeline': 'CI の用意',
  'deployment-pipeline': 'デプロイの仕組み',
  'environment-provisioning': '環境の用意',
  'deployment-execution': 'デプロイの実行',
  'observability-setup': '見張りの用意',
  'incident-response': '障害対応の用意',
  'performance-validation': '性能の確認',
  'feedback-optimization': 'ふり返りと改善',
}

export const stageName = (name: string) => STAGES[name] ?? name
export const phaseName = (name: string) => PHASES[name] ?? name
