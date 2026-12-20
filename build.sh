#!/usr/bin/env bash
# 「我有一计」安卓 APK 构建脚本
# 用法：bash build.sh
# 说明：为避开中文路径在 aapt2/d8 批处理里的编码问题，编译在纯英文工作目录（$TC/_build/wbyj）里进行，
#       最终 APK 复制到 ./dist/我有一计-v1.0.0.apk。工具链位于 C:\Users\ASUS\.workbuddy\toolchains。
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
# 工具链路径：默认是本机的安装位置，其他机器可通过环境变量覆盖
#   WBYJ_TC       工具链根目录（下面应有 jdk-17 与 android-sdk）
#   WBYJ_JDK      JDK 目录（默认 $TC/jdk-17/jdk-17.0.21.1+2）
#   WBYJ_KEY_DIR  签名密钥存放目录（默认 $TC/keys，不随构建清空，便于覆盖安装）
TC="${WBYJ_TC:-/c/Users/ASUS/.workbuddy/toolchains}"
JDK="${WBYJ_JDK:-$TC/jdk-17/jdk-17.0.21.1+2}"
SDK="$TC/android-sdk"
BT="$SDK/build-tools/34.0.0"
PLATFORM="$SDK/platforms/android-34/android.jar"
WORK="$TC/_build/wbyj"
APK_NAME="我有一计-v1.0.0.apk"

if [ ! -x "$JDK/bin/java.exe" ] || [ ! -f "$BT/aapt2.exe" ]; then
    echo "工具链缺失：请确认 $TC 下存在 JDK 17 与 android-sdk（platforms/android-34、build-tools/34.0.0），或用 WBYJ_TC / WBYJ_JDK 指定路径" >&2
    exit 1
fi

# 批处理工具（d8.bat / apksigner.bat）依赖 JAVA_HOME 与 PATH 里的 java
export JAVA_HOME="$(cygpath -w "$JDK")"
export PATH="$JDK/bin:$PATH"

rm -rf "$WORK"
mkdir -p "$WORK/android" "$WORK/gen" "$WORK/classes" "$WORK/dex" "$WORK/out"
cp -r "$ROOT/android/." "$WORK/android/"
mkdir -p "$WORK/android/assets"
cp -r "$ROOT/web" "$WORK/android/assets/web"

# 1) 编译资源
"$BT/aapt2.exe" compile --dir "$WORK/android/res" -o "$WORK/res.zip"

# 2) 链接资源、清单与 assets，生成基础 APK 与 R.java
"$BT/aapt2.exe" link \
    -o "$WORK/base.apk" \
    -I "$PLATFORM" \
    --manifest "$WORK/android/AndroidManifest.xml" \
    -R "$WORK/res.zip" \
    -A "$WORK/android/assets" \
    --java "$WORK/gen" \
    --auto-add-overlay

# 3) 编译 Java
if ! "$JDK/bin/javac.exe" -encoding UTF-8 -source 8 -target 8 \
    -classpath "$PLATFORM" \
    -d "$WORK/classes" \
    "$WORK/android/java/com/woyouyiji/plan/MainActivity.java" > "$WORK/javac.log" 2>&1; then
    cat "$WORK/javac.log"
    exit 1
fi

# 4) 转 dex（收集全部 class，包含内部类，例如导出桥接 MainActivity$ExportBridge）
CLASS_FILES=()
while IFS= read -r f; do CLASS_FILES+=("$f"); done < <(find "$WORK/classes" -name '*.class' | sort)
"$BT/d8.bat" --release --lib "$PLATFORM" --output "$WORK/dex" "${CLASS_FILES[@]}"

# 5) 把 classes.dex 收进 APK
python - "$WORK/base.apk" "$WORK/dex/classes.dex" "$WORK/unaligned.apk" <<'PY'
import sys, zipfile, shutil
base, dex, out = sys.argv[1], sys.argv[2], sys.argv[3]
shutil.copyfile(base, out)
with zipfile.ZipFile(out, 'a', zipfile.ZIP_DEFLATED) as z:
    z.write(dex, 'classes.dex')
PY

# 6) 4 字节对齐
"$BT/zipalign.exe" -f -p 4 "$WORK/unaligned.apk" "$WORK/aligned.apk"

# 7) 签名（本地调试密钥：放在持久化目录，首次自动生成，之后复用同一把，方便覆盖安装升级）
KEY_DIR="${WBYJ_KEY_DIR:-$TC/keys}"
mkdir -p "$KEY_DIR"
KS="$KEY_DIR/wbyj-debug.keystore"
if [ ! -f "$KS" ]; then
    "$JDK/bin/keytool.exe" -genkeypair -keystore "$KS" -storepass android -keypass android \
        -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 \
        -dname "CN=Woyouyiji, OU=Plan, O=Woyouyiji, L=Tianjin, C=CN" >/dev/null 2>&1
fi
"$BT/apksigner.bat" sign --ks "$KS" --ks-pass pass:android --key-pass pass:android \
    --ks-key-alias androiddebugkey --out "$WORK/out/wbyj-v1.0.0.apk" "$WORK/aligned.apk"

# 8) 校验并交付
"$BT/apksigner.bat" verify --verbose "$WORK/out/wbyj-v1.0.0.apk"
"$BT/aapt2.exe" dump badging "$WORK/out/wbyj-v1.0.0.apk" | head -6

mkdir -p "$ROOT/dist"
cp "$WORK/out/wbyj-v1.0.0.apk" "$ROOT/dist/$APK_NAME"
echo "APK 已生成: $ROOT/dist/$APK_NAME"
ls -la "$ROOT/dist/$APK_NAME"
