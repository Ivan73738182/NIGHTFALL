package com.ivangames.nightfall;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Связь по Wi-Fi без интернета: комната на TCP (одна строка — одно сообщение)
 * и поиск комнат по UDP. Без классов Android — только сокеты.
 */
public class LanCore {
    public static final int GAME_PORT = 47821;
    public static final int FIND_PORT = 47822;
    private static final String QUESTION = "NIGHTFALL?";
    private static final String ANSWER = "NIGHTFALL!";
    private static final int MAX_LINE = 512 * 1024;
    private static final int MAX_QUEUE = 120;
    private static final int SILENCE_MS = 12000;
    private static final int MAX_PEERS = 8;

    public interface Listener {
        void onMessage(String peer, String data);
        void onPeer(String peer, boolean open);
        void onRoom(String ip, String info);
    }

    private final Listener listener;
    private final Map<String, Peer> peers = new ConcurrentHashMap<>();
    private final AtomicInteger counter = new AtomicInteger();
    private volatile ServerSocket server;
    private volatile DatagramSocket responder;
    private volatile String info = "{}";

    public LanCore(Listener listener) {
        this.listener = listener;
    }

    /** Открыть комнату. */
    public synchronized void host(String roomInfo) throws IOException {
        stop();
        info = roomInfo;
        ServerSocket socket = new ServerSocket();
        socket.setReuseAddress(true);
        socket.bind(new InetSocketAddress(GAME_PORT));
        server = socket;
        start(() -> accept(socket));
        try {
            DatagramSocket udp = new DatagramSocket(null);
            udp.setReuseAddress(true);
            udp.bind(new InetSocketAddress(FIND_PORT));
            responder = udp;
            start(() -> answer(udp));
        } catch (IOException busy) {
            // Без автопоиска комната всё равно доступна по IP.
        }
    }

    public void setInfo(String roomInfo) {
        info = roomInfo;
    }

    private void accept(ServerSocket socket) {
        while (!socket.isClosed()) {
            try {
                Socket client = socket.accept();
                if (peers.size() >= MAX_PEERS) {
                    client.close();
                    continue;
                }
                open("g" + counter.incrementAndGet(), client);
            } catch (IOException closed) {
                // Сокет закрыт или клиент оборвался — цикл сам это проверит.
            }
        }
    }

    private void answer(DatagramSocket udp) {
        byte[] buffer = new byte[64];
        while (!udp.isClosed()) {
            try {
                DatagramPacket packet = new DatagramPacket(buffer, buffer.length);
                udp.receive(packet);
                String text = new String(packet.getData(), 0, packet.getLength(), StandardCharsets.UTF_8);
                if (!QUESTION.equals(text)) continue;
                byte[] reply = (ANSWER + info).getBytes(StandardCharsets.UTF_8);
                udp.send(new DatagramPacket(reply, reply.length, packet.getSocketAddress()));
            } catch (IOException closed) {
                // см. выше
            }
        }
    }

    /**
     * Найти комнаты; ответы приходят в onRoom.
     * Спрашиваем двумя способами: «всем сразу» и каждый адрес своей сети по отдельности,
     * потому что многие роутеры и точки доступа широковещание не пропускают.
     * Для каждой сети свой сокет с её адресом, чтобы вопрос не ушёл в мобильный интернет.
     */
    public void discover(int millis) {
        Set<String> seen = ConcurrentHashMap.newKeySet();
        List<InterfaceAddress> networks = localInterfaces();
        if (networks.isEmpty()) start(() -> search(null, millis, seen));
        for (InterfaceAddress network : networks) start(() -> search(network, millis, seen));
    }

    private void search(InterfaceAddress network, int millis, Set<String> seen) {
        try (DatagramSocket udp = searchSocket(network)) {
            udp.setBroadcast(true);
            byte[] question = QUESTION.getBytes(StandardCharsets.UTF_8);
            long end = System.currentTimeMillis() + millis;
            List<InetAddress> everyone = new ArrayList<>();
            if (network != null && network.getBroadcast() != null) everyone.add(network.getBroadcast());
            everyone.add(InetAddress.getByName("255.255.255.255"));
            ask(udp, question, everyone);
            if (network != null) {
                ask(udp, question, neighbours(network.getAddress(), network.getNetworkPrefixLength()));
                ask(udp, question, everyone); // первый вопрос мог потеряться
            }
            byte[] buffer = new byte[2048];
            long left;
            while ((left = end - System.currentTimeMillis()) > 0) {
                udp.setSoTimeout((int) left);
                DatagramPacket packet = new DatagramPacket(buffer, buffer.length);
                udp.receive(packet);
                String text = new String(packet.getData(), 0, packet.getLength(), StandardCharsets.UTF_8);
                String ip = packet.getAddress().getHostAddress();
                if (text.startsWith(ANSWER) && seen.add(ip)) {
                    listener.onRoom(ip, text.substring(ANSWER.length()));
                }
            }
        } catch (SocketTimeoutException done) {
            // Время поиска вышло.
        } catch (IOException ignored) {
            // Нет сети — список останется пустым.
        }
    }

    private static DatagramSocket searchSocket(InterfaceAddress network) throws IOException {
        if (network != null) {
            try {
                return new DatagramSocket(new InetSocketAddress(network.getAddress(), 0));
            } catch (IOException refused) {
                // Система не даёт выбрать адрес — ищем обычным сокетом.
            }
        }
        return new DatagramSocket();
    }

    private static void ask(DatagramSocket udp, byte[] question, List<InetAddress> targets) {
        int sent = 0;
        for (InetAddress target : targets) {
            try {
                udp.send(new DatagramPacket(question, question.length, target, FIND_PORT));
                // Маленькими пачками: телефон не успевает отправить сотни пакетов разом.
                if (++sent % 32 == 0) Thread.sleep(15);
            } catch (IOException unreachable) {
                // До этого адреса не достучаться — идём дальше.
            } catch (InterruptedException stopped) {
                Thread.currentThread().interrupt();
                return;
            }
        }
    }

    /** Все соседи по подсети (не больше 254), кроме самого телефона. */
    static List<InetAddress> neighbours(InetAddress own, int prefix) throws IOException {
        int bits = Math.max(24, Math.min(30, prefix));
        int mask = -1 << (32 - bits);
        int self = toInt(own);
        int first = self & mask;
        int last = first | ~mask;
        List<InetAddress> list = new ArrayList<>();
        for (int ip = first + 1; ip < last; ip++) {
            if (ip == self) continue;
            list.add(InetAddress.getByAddress(new byte[] {
                (byte) (ip >>> 24), (byte) (ip >>> 16), (byte) (ip >>> 8), (byte) ip }));
        }
        return list;
    }

    private static int toInt(InetAddress address) {
        byte[] b = address.getAddress();
        return (b[0] & 255) << 24 | (b[1] & 255) << 16 | (b[2] & 255) << 8 | (b[3] & 255);
    }

    /** Войти в комнату. Соединение получает имя "host". */
    public synchronized void join(String ip, int millis) throws IOException {
        stop();
        Socket socket = new Socket();
        try {
            bindNear(socket, ip);
            socket.connect(new InetSocketAddress(ip, GAME_PORT), millis);
        } catch (IOException failed) {
            socket.close();
            throw failed;
        }
        open("host", socket);
    }

    /** Подключаться с того своего адреса, который в одной подсети с хостом. */
    private static void bindNear(Socket socket, String ip) throws IOException {
        InetAddress host = InetAddress.getByName(ip);
        if (!(host instanceof Inet4Address)) return;
        for (InterfaceAddress network : localInterfaces()) {
            int bits = network.getNetworkPrefixLength();
            if (bits < 8 || bits > 30) continue;
            int mask = -1 << (32 - bits);
            if ((toInt(host) & mask) != (toInt(network.getAddress()) & mask)) continue;
            socket.bind(new InetSocketAddress(network.getAddress(), 0));
            return;
        }
    }

    public void send(String id, String data) {
        Peer peer = peers.get(id);
        if (peer == null) return;
        // Получатель не успевает читать — связь всё равно уже потеряна.
        if (peer.queue.size() >= MAX_QUEUE) peer.abort();
        else peer.queue.offer(data);
    }

    /** Закрыть соединение, сначала отправив всё, что уже в очереди. */
    public void disconnect(String id) {
        Peer peer = peers.get(id);
        if (peer != null) peer.queue.offer(Peer.END);
    }

    public synchronized void stop() {
        ServerSocket socket = server;
        DatagramSocket udp = responder;
        server = null;
        responder = null;
        try {
            if (socket != null) socket.close();
        } catch (IOException ignored) {
            // уже закрыт
        }
        if (udp != null) udp.close();
        for (Peer peer : peers.values()) {
            peers.remove(peer.id); // о своём выходе себе не сообщаем
            peer.queue.offer(Peer.END);
        }
    }

    private void open(String id, Socket socket) throws IOException {
        socket.setTcpNoDelay(true);
        socket.setSoTimeout(SILENCE_MS);
        Peer peer = new Peer(id, socket);
        peers.put(id, peer);
        listener.onPeer(id, true);
        start(peer::read);
        start(peer::write);
    }

    private static void start(Runnable task) {
        Thread thread = new Thread(task, "lan");
        thread.setDaemon(true);
        thread.start();
    }

    /** IPv4-адреса телефона в локальных сетях (Wi-Fi или своя точка доступа). */
    public static List<String> addresses() {
        List<String> found = new ArrayList<>();
        for (InterfaceAddress address : localInterfaces()) found.add(address.getAddress().getHostAddress());
        return found;
    }

    private static List<InterfaceAddress> localInterfaces() {
        List<InterfaceAddress> wifi = new ArrayList<>();
        List<InterfaceAddress> other = new ArrayList<>();
        try {
            for (NetworkInterface card : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!card.isUp() || card.isLoopback()) continue;
                String name = card.getName();
                // Мобильный интернет и VPN — не локальная сеть, там друзей нет.
                if (name.startsWith("rmnet") || name.startsWith("ccmni") || name.startsWith("tun")
                    || name.startsWith("ppp") || name.startsWith("v4-")) continue;
                for (InterfaceAddress address : card.getInterfaceAddresses()) {
                    InetAddress ip = address.getAddress();
                    if (!(ip instanceof Inet4Address) || !ip.isSiteLocalAddress()) continue;
                    if (name.startsWith("wlan") || name.startsWith("ap") || name.startsWith("swlan")) wifi.add(address);
                    else other.add(address);
                }
            }
        } catch (IOException ignored) {
            // список сетей недоступен
        }
        wifi.addAll(other);
        return wifi;
    }

    private class Peer {
        static final String END = "\u0000end";
        final String id;
        final Socket socket;
        final LinkedBlockingQueue<String> queue = new LinkedBlockingQueue<>();

        Peer(String id, Socket socket) {
            this.id = id;
            this.socket = socket;
        }

        void read() {
            try (InputStream in = new BufferedInputStream(socket.getInputStream())) {
                ByteArrayOutputStream line = new ByteArrayOutputStream();
                int b;
                while ((b = in.read()) >= 0) {
                    if (b == '\n') {
                        listener.onMessage(id, new String(line.toByteArray(), StandardCharsets.UTF_8));
                        line.reset();
                    } else if (line.size() < MAX_LINE) line.write(b);
                    else break;
                }
            } catch (IOException lost) {
                // обрыв или тишина дольше SILENCE_MS
            }
            close();
        }

        void write() {
            try {
                OutputStream out = new BufferedOutputStream(socket.getOutputStream());
                while (!socket.isClosed()) {
                    String data = queue.take();
                    if (END.equals(data)) break;
                    out.write(data.getBytes(StandardCharsets.UTF_8));
                    out.write('\n');
                    if (queue.isEmpty()) out.flush();
                }
                out.flush();
            } catch (IOException | InterruptedException lost) {
                // закрываем ниже
            }
            close();
        }

        void abort() {
            close();
            queue.clear();
            queue.offer(END);
        }

        void close() {
            try {
                socket.close();
            } catch (IOException ignored) {
                // уже закрыт
            }
            queue.offer(END);
            if (peers.remove(id, this)) listener.onPeer(id, false);
        }
    }
}
