import { app } from './app';
import { env } from './config/env';

app.listen(env.PORT, () => {
  console.log(`🚀 Nuvora API berjalan di http://localhost:${env.PORT}`);
});
