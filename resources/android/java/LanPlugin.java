package com.ivangames.nightfall;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.wifi.WifiManager;
import android.os.Build;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;

/** Мост между игрой (JavaScript) и LanCore. */
@CapacitorPlugin(name = "Lan")
public class LanPlugin extends Plugin implements LanCore.Listener {
    private final LanCore core = new LanCore(this);
    private WifiManager.MulticastLock lock;
    private WifiManager.WifiLock awake;

    private WifiManager wifi() {
        return (WifiManager) getContext().getApplicationContext().getSystemService(Context.WIFI_SERVICE);
    }

    private ConnectivityManager connectivity() {
        return (ConnectivityManager) getContext().getApplicationContext().getSystemService(Context.CONNECTIVITY_SERVICE);
    }

    /**
     * Если у Wi-Fi нет интернета, Android шлёт всё через мобильную связь.
     * Привязываем игру к Wi-Fi. Когда телефон сам раздаёт точку доступа, такой сети нет — и не нужно.
     */
    @SuppressWarnings("deprecation")
    private void useWifi() {
        ConnectivityManager manager = connectivity();
        if (manager == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return;
        try {
            Network found = null;
            for (Network network : manager.getAllNetworks()) {
                NetworkCapabilities caps = manager.getNetworkCapabilities(network);
                if (caps == null || !caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) continue;
                if (caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) continue;
                found = network;
            }
            manager.bindProcessToNetwork(found); // null снимает старую привязку
        } catch (RuntimeException refused) {
            // Не получилось — ищем как раньше.
        }
    }

    /** Многие телефоны без этого не слышат поисковые пакеты. */
    private synchronized void hearBroadcasts() {
        WifiManager wifi = wifi();
        if (wifi == null || lock != null) return;
        lock = wifi.createMulticastLock("nightfall");
        lock.setReferenceCounted(false);
        lock.acquire();
    }

    /** Без этого Wi-Fi экономит батарею, и пакеты приходят рывками с задержкой. */
    @SuppressWarnings("deprecation")
    private synchronized void keepWifiAwake() {
        WifiManager wifi = wifi();
        if (wifi == null || awake != null) return;
        int mode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
            ? WifiManager.WIFI_MODE_FULL_LOW_LATENCY : WifiManager.WIFI_MODE_FULL_HIGH_PERF;
        try {
            awake = wifi.createWifiLock(mode, "nightfall");
            awake.setReferenceCounted(false);
            awake.acquire();
        } catch (RuntimeException refused) {
            awake = null; // играть можно и без этого
        }
    }

    @PluginMethod
    public void host(PluginCall call) {
        useWifi();
        try {
            core.host(call.getString("info", "{}"));
        } catch (IOException error) {
            call.reject("Не удалось открыть комнату: " + error.getMessage());
            return;
        }
        keepWifiAwake();
        hearBroadcasts();
        call.resolve(ips());
    }

    @PluginMethod
    public void addresses(PluginCall call) {
        call.resolve(ips());
    }

    private JSObject ips() {
        JSArray list = new JSArray();
        for (String ip : LanCore.addresses()) list.put(ip);
        JSObject result = new JSObject();
        result.put("ips", list);
        return result;
    }

    @PluginMethod
    public void setInfo(PluginCall call) {
        core.setInfo(call.getString("info", "{}"));
        call.resolve();
    }

    @PluginMethod
    public void discover(PluginCall call) {
        useWifi();
        hearBroadcasts();
        core.discover(1800);
        call.resolve();
    }

    @PluginMethod
    public void join(PluginCall call) {
        String ip = call.getString("ip", "");
        new Thread(() -> {
            try {
                useWifi();
                core.join(ip, 4000);
                keepWifiAwake(); // после join: внутри него старая связь закрывается
                call.resolve();
            } catch (IOException error) {
                call.reject("Нет ответа от " + ip);
            }
        }).start();
    }

    @PluginMethod
    public void send(PluginCall call) {
        core.send(call.getString("peer", ""), call.getString("data", ""));
        call.resolve();
    }

    @PluginMethod
    public void disconnect(PluginCall call) {
        core.disconnect(call.getString("peer", ""));
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        shutdown();
        call.resolve();
    }

    private void shutdown() {
        core.stop();
        ConnectivityManager manager = connectivity();
        if (manager != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) manager.bindProcessToNetwork(null);
        if (awake != null) {
            awake.release();
            awake = null;
        }
        if (lock != null) {
            lock.release();
            lock = null;
        }
    }

    @Override
    protected void handleOnDestroy() {
        shutdown();
        super.handleOnDestroy();
    }

    @Override
    public void onMessage(String peer, String data) {
        JSObject event = new JSObject();
        event.put("peer", peer);
        event.put("data", data);
        notifyListeners("message", event);
    }

    @Override
    public void onPeer(String peer, boolean open) {
        JSObject event = new JSObject();
        event.put("peer", peer);
        event.put("open", open);
        notifyListeners("peer", event);
    }

    @Override
    public void onRoom(String ip, String info) {
        JSObject event = new JSObject();
        event.put("ip", ip);
        event.put("info", info);
        notifyListeners("room", event);
    }
}
