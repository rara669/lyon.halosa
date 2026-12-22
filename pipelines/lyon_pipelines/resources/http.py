"""Client HTTP partagé : timeouts, user-agent identifiable et retries.

Les API publiques tombent ou limitent le débit de temps en temps : on réessaie
les erreurs temporaires (réseau, 429, 5xx) avec un délai croissant, et on
laisse remonter les autres (401, 404…) pour que le run Dagster échoue
clairement.
"""

import time
from typing import Any

import dagster as dg
import httpx

RETRYABLE_STATUS = {429, 500, 502, 503, 504}


def build_url(url: str, params: dict[str, Any] | None = None) -> str:
    """URL complète (avec paramètres) — stockée dans raw.*.source_url pour la traçabilité."""
    return str(httpx.URL(url, params=params or {}))


class HttpClientResource(dg.ConfigurableResource):
    timeout_seconds: float = 60.0
    max_attempts: int = 4
    backoff_seconds: float = 2.0
    user_agent: str = "lyon-data-pipeline/0.1 (+https://dashboard-lyon.halosta.fr)"

    def request(
        self,
        method: str,
        url: str,
        params: dict[str, Any] | None = None,
        data: dict[str, Any] | None = None,
        auth: tuple[str, str] | None = None,
        timeout_seconds: float | None = None,
    ) -> httpx.Response:
        last_error: Exception | None = None
        with httpx.Client(
            timeout=timeout_seconds or self.timeout_seconds,
            headers={"User-Agent": self.user_agent},
            follow_redirects=True,
        ) as client:
            for attempt in range(1, self.max_attempts + 1):
                try:
                    response = client.request(method, url, params=params, data=data, auth=auth)
                    if response.status_code not in RETRYABLE_STATUS:
                        response.raise_for_status()
                        return response
                    last_error = httpx.HTTPStatusError(
                        f"HTTP {response.status_code}", request=response.request, response=response
                    )
                except httpx.TransportError as exc:  # timeout, DNS, connexion coupée…
                    last_error = exc
                if attempt < self.max_attempts:
                    time.sleep(self.backoff_seconds * 2 ** (attempt - 1))
        raise RuntimeError(f"Échec après {self.max_attempts} tentatives : {url}") from last_error

    def request_json(self, method: str, url: str, **kwargs: Any) -> Any:
        return self.request(method, url, **kwargs).json()

    def get_json(
        self,
        url: str,
        params: dict[str, Any] | None = None,
        auth: tuple[str, str] | None = None,
    ) -> Any:
        return self.request_json("GET", url, params=params, auth=auth)

    def get_bytes(self, url: str, auth: tuple[str, str] | None = None) -> bytes:
        """Téléchargement d'un fichier (ex. zip GTFS), avec un délai plus long."""
        return self.request("GET", url, auth=auth, timeout_seconds=300).content
