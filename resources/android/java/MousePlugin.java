package com.ivangames.nightfall;

import android.os.Build;
import android.view.InputDevice;
import android.view.MotionEvent;
import android.view.View;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Захват мыши: WebView сам этого не умеет, поэтому движения передаём в игру отсюда. */
@CapacitorPlugin(name = "Mouse")
public class MousePlugin extends Plugin {
    @PluginMethod
    public void capture(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            call.reject("Захват мыши есть с Android 8");
            return;
        }
        getActivity().runOnUiThread(() -> {
            View view = getBridge().getWebView();
            view.setFocusableInTouchMode(true);
            view.requestFocus();
            view.setOnCapturedPointerListener((v, event) -> {
                handle(event, v.getResources().getDisplayMetrics().density);
                return true;
            });
            view.requestPointerCapture();
            call.resolve();
        });
    }

    @PluginMethod
    public void release(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            getActivity().runOnUiThread(() -> getBridge().getWebView().releasePointerCapture());
        }
        call.resolve();
    }

    private void handle(MotionEvent event, float density) {
        // Только мышь: тачпад присылает не смещения, а координаты пальца.
        if (!event.isFromSource(InputDevice.SOURCE_MOUSE_RELATIVE)) return;
        int action = event.getActionMasked();
        if (action == MotionEvent.ACTION_MOVE) {
            float dx = event.getX();
            float dy = event.getY();
            for (int i = 0; i < event.getHistorySize(); i++) {
                dx += event.getHistoricalX(i);
                dy += event.getHistoricalY(i);
            }
            JSObject data = new JSObject();
            data.put("dx", dx / density);
            data.put("dy", dy / density);
            notifyListeners("mouse", data);
        } else if (action == MotionEvent.ACTION_BUTTON_PRESS) {
            int pressed = event.getActionButton();
            JSObject data = new JSObject();
            data.put("button", pressed == MotionEvent.BUTTON_SECONDARY ? 2 : pressed == MotionEvent.BUTTON_PRIMARY ? 0 : 1);
            notifyListeners("button", data);
        } else if (action == MotionEvent.ACTION_SCROLL) {
            float scroll = event.getAxisValue(MotionEvent.AXIS_VSCROLL);
            if (scroll == 0) return;
            JSObject data = new JSObject();
            data.put("step", scroll > 0 ? -1 : 1);
            notifyListeners("wheel", data);
        }
    }
}
