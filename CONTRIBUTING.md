# 贡献指南 (Contributing)

感谢你对 **Lumen Music** 的关注！本项目由 AI 辅助生成并开源，欢迎提交 Issue、功能建议和 Pull Request。

## 开发流程

1. Fork 本仓库并创建你的功能分支：
   ```bash
   git checkout -b feat/your-feature
   ```
2. 安装依赖并启动开发模式：
   ```bash
   npm install
   npm run dev
   ```
3. 提交代码前请确保类型检查与构建全部通过：
   ```bash
   npm run typecheck
   npm run build
   ```
4. 提交 Pull Request，并简要说明改动目的与验证方式。

## 提交规范建议

推荐使用简洁的语义化前缀：
- `feat:` 新功能
- `fix:` Bug 修复
- `perf:` 性能优化
- `ui:` 界面与样式调整
- `docs:` 文档更新
- `refactor:` 重构
