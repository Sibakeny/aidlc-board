"""The check that a request came through the Kiro Crew gateway."""
import base64
import sys
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))
sys.path.insert(0, str(ROOT / "tests"))

import proxy_auth  # noqa: E402
from deep_json import TooDeep  # noqa: E402
from signing import SECRET, encode_claim, gateway_headers  # noqa: E402

METHOD, TARGET, BODY = "POST", "/api/questions/answer?x=%E3%81%82", b'{"a":1}'
NOW = 1791589507


def gateway(now=NOW, secret=SECRET, **options):
    return proxy_auth.Gateway(secret, clock=lambda: now, **options)


class GatewaysOwnSignaturesTest(unittest.TestCase):
    """Values made by Kiro Crew's own signer (kiro_crew.apps.proxy_auth), secret "vector-secret"."""

    HEADERS = {
        "X-KiroCrew-Proxy-Nonce": "0123456789abcdef0123456789abcdef",
        "X-KiroCrew-Proxy-V2": "1791589507:ddb82ebc35b209905ab4f499b01d8cd446ef35c3db740a06c48163dfda729909",
        "X-KiroCrew-Principal": (
            "eyJpc3N1ZWRBdCI6MTc5MTU4OTUwNywia2luZCI6Im93bmVyLXNlc3Npb24iLCJvd25lcklkIjoiZGVtby1vd25lciIs"
            "InJlcXVlc3RJZCI6IjAxMjM0NTY3ODlhYmNkZWYwMTIzNDU2Nzg5YWJjZGVmIiwidmVyc2lvbiI6MX0"
            ".6b153d800268b424af2f895d4d17d407982b97561bc7bf2ee598c114e3355475"
        ),
    }

    def test_the_gateways_signature_is_accepted(self):
        self.assertTrue(gateway(secret="vector-secret").forwarded(METHOD, TARGET, BODY, self.HEADERS))

    def test_the_gateways_claim_names_the_caller(self):
        self.assertEqual(gateway(secret="vector-secret").caller(METHOD, TARGET, BODY, self.HEADERS), "owner-session")

    def test_this_file_signs_the_same_way(self):
        ours = gateway_headers(
            METHOD, TARGET, BODY, secret="vector-secret", now=NOW,
            nonce="0123456789abcdef0123456789abcdef", request_id="0123456789abcdef0123456789abcdef",
            owner_id="demo-owner",
        )
        self.assertEqual(ours, self.HEADERS)


class ForwardedTest(unittest.TestCase):
    def test_a_signed_request_passes_once(self):
        checker, headers = gateway(), gateway_headers(METHOD, TARGET, BODY, now=NOW)
        self.assertTrue(checker.forwarded(METHOD, TARGET, BODY, headers))
        self.assertFalse(checker.forwarded(METHOD, TARGET, BODY, headers))  # the same bytes again

    def test_anything_changed_fails(self):
        headers = gateway_headers(METHOD, TARGET, BODY, now=NOW)
        changes = {
            "method": ("GET", TARGET, BODY, headers),
            "target": (METHOD, TARGET + "&y=1", BODY, headers),
            "body": (METHOD, TARGET, BODY + b" ", headers),
            "nonce": (METHOD, TARGET, BODY, {**headers, "X-KiroCrew-Proxy-Nonce": "f" * 32}),
            "no headers": (METHOD, TARGET, BODY, {}),
            "no nonce": (METHOD, TARGET, BODY, {"X-KiroCrew-Proxy-V2": headers["X-KiroCrew-Proxy-V2"]}),
            "malformed": (METHOD, TARGET, BODY, {**headers, "X-KiroCrew-Proxy-V2": "soon:abc"}),
        }
        for name, request in changes.items():
            with self.subTest(changed=name):
                self.assertFalse(gateway().forwarded(*request))

    def test_another_secret_or_no_secret_fails(self):
        headers = gateway_headers(METHOD, TARGET, BODY, now=NOW)
        self.assertFalse(gateway(secret="another").forwarded(METHOD, TARGET, BODY, headers))
        unsigned = gateway_headers(METHOD, TARGET, BODY, now=NOW, secret="")
        self.assertFalse(gateway(secret="").forwarded(METHOD, TARGET, BODY, unsigned))

    def test_a_signature_lasts_sixty_seconds(self):
        headers = gateway_headers(METHOD, TARGET, BODY, now=NOW)
        self.assertTrue(gateway(now=NOW + 60).forwarded(METHOD, TARGET, BODY, headers))
        self.assertFalse(gateway(now=NOW + 61).forwarded(METHOD, TARGET, BODY, headers))
        self.assertFalse(gateway(now=NOW - 61).forwarded(METHOD, TARGET, BODY, headers))

    def test_a_full_record_refuses_new_requests_instead_of_forgetting_old_ones(self):
        checker = gateway(max_ids=1)
        first, second = (gateway_headers(METHOD, TARGET, BODY, now=NOW) for _ in range(2))
        self.assertTrue(checker.forwarded(METHOD, TARGET, BODY, first))
        self.assertFalse(checker.forwarded(METHOD, TARGET, BODY, second))
        self.assertFalse(checker.forwarded(METHOD, TARGET, BODY, first))

    def test_used_ids_are_forgotten_after_their_window(self):
        clock = [NOW]
        checker = proxy_auth.Gateway(SECRET, clock=lambda: clock[0], max_ids=1)
        self.assertTrue(checker.forwarded(METHOD, TARGET, BODY, gateway_headers(METHOD, TARGET, BODY, now=NOW)))
        clock[0] = NOW + 121
        later = gateway_headers(METHOD, TARGET, BODY, now=NOW + 121)
        self.assertTrue(checker.forwarded(METHOD, TARGET, BODY, later))


class CallerTest(unittest.TestCase):
    def test_each_kind_of_caller_is_named(self):
        for kind in ("owner-session", "app-token", "agent-tool", "none"):
            with self.subTest(kind=kind):
                headers = gateway_headers(METHOD, TARGET, BODY, kind=kind, now=NOW)
                self.assertEqual(gateway().caller(METHOD, TARGET, BODY, headers), kind)

    def test_no_claim_or_a_changed_request_names_nobody(self):
        headers = gateway_headers(METHOD, TARGET, BODY, now=NOW)
        self.assertIsNone(gateway().caller(METHOD, TARGET, BODY, gateway_headers(METHOD, TARGET, BODY, kind=None, now=NOW)))
        self.assertIsNone(gateway().caller(METHOD, TARGET, BODY + b" ", headers))
        self.assertIsNone(gateway().caller("GET", TARGET, BODY, headers))
        self.assertIsNone(gateway(secret="another").caller(METHOD, TARGET, BODY, headers))
        self.assertIsNone(gateway(now=NOW + 61).caller(METHOD, TARGET, BODY, headers))

    def test_a_claim_is_good_for_one_request(self):
        checker, headers = gateway(), gateway_headers(METHOD, TARGET, BODY, now=NOW)
        self.assertEqual(checker.caller(METHOD, TARGET, BODY, headers), "owner-session")
        self.assertIsNone(checker.caller(METHOD, TARGET, BODY, headers))

    def test_a_claim_of_another_shape_names_nobody(self):
        good = {"issuedAt": NOW, "kind": "owner-session", "ownerId": "o", "requestId": "a" * 32, "version": 1}
        shapes = {
            "extra field": {**good, "admin": True},
            "missing field": {k: v for k, v in good.items() if k != "ownerId"},
            "other version": {**good, "version": 2},
            "unknown kind": {**good, "kind": "root"},
            "owner without an id": {**good, "ownerId": ""},
            "agent with an owner id": {**good, "kind": "agent-tool"},
            "short request id": {**good, "requestId": "abc"},
            "time as text": {**good, "issuedAt": str(NOW)},
            "not an object": [good],
        }
        for name, claim in shapes.items():
            with self.subTest(shape=name):
                self.assertIsNone(proxy_auth._claim(encode_claim(claim)))
        self.assertIsNone(proxy_auth._claim("not base64 json"))
        self.assertEqual(proxy_auth._claim(encode_claim(good)), good)

    def test_a_claim_nested_too_deep_to_read_names_nobody(self):
        good = {"issuedAt": NOW, "kind": "owner-session", "ownerId": "o", "requestId": "a" * 32, "version": 1}
        # As deep as a header may be long: whatever this Python makes of it, it is no claim.
        deep = base64.urlsafe_b64encode(b"[" * 3000).decode("ascii").rstrip("=")
        self.assertLessEqual(len(deep), proxy_auth.MAX_HEADER_LENGTH)
        self.assertIsNone(proxy_auth._claim(deep))
        # A Python that gives up on such text gives no claim, and no error that would become a 500.
        with mock.patch.object(proxy_auth, "json", TooDeep):
            self.assertIsNone(proxy_auth._claim(encode_claim(good)))


if __name__ == "__main__":
    unittest.main()
