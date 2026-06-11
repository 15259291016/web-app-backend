import json

from redis import Redis

from .config import settings


def get_redis() -> Redis:
    return Redis.from_url(settings.redis_url, decode_responses=True)


def enqueue_job(payload: dict) -> None:
    client = get_redis()
    client.rpush(settings.redis_queue_name, json.dumps(payload))


def publish_job_event(payload: dict) -> None:
    client = get_redis()
    client.publish(settings.redis_events_channel, json.dumps(payload))
