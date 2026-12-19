# okproof-semantic-auditor

An optional, separate package. It asks a model you supply whether a test body really matches its criterion. It is
advisory: it returns advice and never changes a verdict. See `docs/semantic-auditor.md` in the okproof repository.

```js
import { auditAll, adviceFile } from 'okproof-semantic-auditor';
const model = async (prompt) => /* call your own model, return its text */;
const advice = await auditAll(model, inputs);
// write adviceFile('142', advice) to .okproof/audit-142.json
```

No dependencies. It never picks a provider or reads a key.
