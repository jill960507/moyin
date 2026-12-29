# Reuse the same temporary site and the same binner as the shader experiment.
from pathlib import Path
exec(Path('run.py').read_text().split('for g in (1,6):')[0])
prefix=Path('gpu.js').read_text().split('  const adapter=await')[0]
save('fallback.json',page.evaluate(prefix+Path('fallback.js').read_text(),[1,'']))
browser.close();pw.stop()
