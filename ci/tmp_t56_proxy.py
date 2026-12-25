"""TEMPORARY (T56): passes bytes from 3005 to 3006 as they come, and says when."""
import socket, sys, threading, time

T0 = [0]


def say(*a):
    print(time.strftime("%H:%M:%S", time.gmtime()) + f".{int(time.time() * 1000) % 1000:03}", *a, flush=True)


def pump(src, dst, n, way):
    named = False
    try:
        while data := src.recv(65536):
            line = data.split(b"\r\n", 1)[0][:90]
            if way == ">" and b" HTTP/1.1" in line:
                named = b"/v1/account" in line
                ACCOUNT[n] = named
            if ACCOUNT.get(n):
                # The tokens of the test accounts are not worth a line.
                shown = b"\r\n".join(l for l in data.split(b"\r\n") if not l.lower().startswith(b"authorization"))
                say(n, way, len(data), shown[:1200])
            else:
                say(n, way, len(data), line)
            dst.sendall(data)
        say(n, way, "closed")
    except OSError as e:
        say(n, way, "broken", e)
    for s in (src, dst):
        try:
            s.shutdown(socket.SHUT_RDWR)
        except OSError:
            pass


ACCOUNT = {}
listener = socket.create_server(("0.0.0.0", 3005), backlog=64)
while True:
    client, _ = listener.accept()
    T0[0] += 1
    n = T0[0]
    try:
        server = socket.create_connection(("127.0.0.1", 3006), 5)
        server.settimeout(None)
    except OSError:
        client.close()
        continue
    say(n, "opened")
    threading.Thread(target=pump, args=(client, server, n, ">"), daemon=True).start()
    threading.Thread(target=pump, args=(server, client, n, "<"), daemon=True).start()
