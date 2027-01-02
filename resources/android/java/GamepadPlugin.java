package com.ivangames.nightfall;

import android.content.Context;
import android.hardware.input.InputManager;
import android.os.Handler;
import android.os.Looper;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Bluetooth-геймпад. События перехватывает MainActivity и отдаёт сюда: так видны настоящие
 * коды кнопок, а WebView не нажимает по ним свои кнопки. Пока захват выключен (режимы
 * «Телефон» и «Мышь»), всё идёт как раньше.
 */
@CapacitorPlugin(name = "Gamepad")
public class GamepadPlugin extends Plugin implements InputManager.InputDeviceListener {
    static GamepadPlugin active;

    private static final int[] AXES = {
        MotionEvent.AXIS_X, MotionEvent.AXIS_Y, MotionEvent.AXIS_Z, MotionEvent.AXIS_RZ,
        MotionEvent.AXIS_RX, MotionEvent.AXIS_RY, MotionEvent.AXIS_HAT_X, MotionEvent.AXIS_HAT_Y,
        MotionEvent.AXIS_LTRIGGER, MotionEvent.AXIS_RTRIGGER, MotionEvent.AXIS_BRAKE, MotionEvent.AXIS_GAS,
    };
    private static final String[] NAMES = {
        "X", "Y", "Z", "RZ", "RX", "RY", "HAT_X", "HAT_Y", "LTRIGGER", "RTRIGGER", "BRAKE", "GAS",
    };

    private boolean capturing = false;

    @Override
    public void load() {
        active = this;
        InputManager manager = (InputManager) getContext().getSystemService(Context.INPUT_SERVICE);
        manager.registerInputDeviceListener(this, new Handler(Looper.getMainLooper()));
    }

    @PluginMethod
    public void capture(PluginCall call) {
        capturing = Boolean.TRUE.equals(call.getBoolean("on", false));
        call.resolve();
    }

    @PluginMethod
    public void devices(PluginCall call) {
        call.resolve(list());
    }

    private static boolean isPad(InputDevice device) {
        if (device == null || device.isVirtual()) return false;
        int sources = device.getSources();
        return (sources & InputDevice.SOURCE_GAMEPAD) == InputDevice.SOURCE_GAMEPAD
            || (sources & InputDevice.SOURCE_JOYSTICK) == InputDevice.SOURCE_JOYSTICK;
    }

    private JSObject list() {
        JSArray found = new JSArray();
        for (int id : InputDevice.getDeviceIds()) {
            InputDevice device = InputDevice.getDevice(id);
            if (!isPad(device)) continue;
            JSObject item = new JSObject();
            item.put("name", device.getName());
            item.put("hasZ", device.getMotionRange(MotionEvent.AXIS_Z) != null
                && device.getMotionRange(MotionEvent.AXIS_RZ) != null);
            found.put(item);
        }
        JSObject result = new JSObject();
        result.put("devices", found);
        return result;
    }

    @Override
    public void onInputDeviceAdded(int id) {
        notifyListeners("devices", list());
    }

    @Override
    public void onInputDeviceRemoved(int id) {
        notifyListeners("devices", list());
    }

    @Override
    public void onInputDeviceChanged(int id) {
        notifyListeners("devices", list());
    }

    /** true — кнопка геймпада, дальше её не пускаем. */
    boolean key(KeyEvent event) {
        if (!capturing || !isPad(event.getDevice())) return false;
        int code = event.getKeyCode();
        if (code == KeyEvent.KEYCODE_VOLUME_UP || code == KeyEvent.KEYCODE_VOLUME_DOWN) return false;
        if (event.getRepeatCount() == 0) {
            JSObject data = new JSObject();
            data.put("code", code);
            data.put("down", event.getAction() == KeyEvent.ACTION_DOWN);
            notifyListeners("key", data);
        }
        return true;
    }

    /** true — движение стиков, дальше не пускаем. */
    boolean motion(MotionEvent event) {
        if (!capturing || !event.isFromSource(InputDevice.SOURCE_JOYSTICK)) return false;
        if (event.getActionMasked() != MotionEvent.ACTION_MOVE) return false;
        JSObject axes = new JSObject();
        for (int i = 0; i < AXES.length; i++) {
            axes.put(NAMES[i], (double) event.getAxisValue(AXES[i]));
        }
        JSObject data = new JSObject();
        data.put("axes", axes);
        notifyListeners("axes", data);
        return true;
    }
}
