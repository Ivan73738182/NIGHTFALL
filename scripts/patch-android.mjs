// Альбомная ориентация, полный экран и иконка. Запускается после `cap add android`.
import { copyFileSync, cpSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

const manifest = 'android/app/src/main/AndroidManifest.xml';
const xml = readFileSync(manifest, 'utf8');
if (!xml.includes('screenOrientation')) {
  writeFileSync(manifest, xml.replace('<activity', '<activity\n            android:screenOrientation="sensorLandscape"'));
}

writeFileSync(
  'android/app/src/main/java/com/ivangames/nightfall/MainActivity.java',
  `package com.ivangames.nightfall;

import android.graphics.Color;
import android.os.Bundle;
import android.view.WindowManager;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Пока грузится игра, вокруг не должно быть серых полос.
        getWindow().getDecorView().setBackgroundColor(Color.rgb(5, 7, 10));
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        hideBars();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideBars();
    }

    private void hideBars() {
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        WindowInsetsControllerCompat c =
            WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        c.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        c.hide(WindowInsetsCompat.Type.systemBars());
    }
}
`,
);

// Номер версии растёт с каждой сборкой, чтобы Android принимал обновление.
const run = Number(process.env.GITHUB_RUN_NUMBER);
if (run > 0) {
  const gradle = 'android/app/build.gradle';
  const text = readFileSync(gradle, 'utf8');
  writeFileSync(gradle, text.replace(/versionCode \d+/, `versionCode ${run}`));
}

// Фирменная иконка и тёмный экран запуска вместо стандартных.
const res = 'android/app/src/main/res';
cpSync('resources/android/res', res, { recursive: true });
for (const file of readdirSync(res, { recursive: true })) {
  if (basename(file) === 'splash.png') copyFileSync('resources/android/splash.png', join(res, file));
}
