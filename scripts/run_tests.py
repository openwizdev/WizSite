import argparse
import multiprocessing
from multiprocessing.connection import wait
import os
import signal
import sys
import time
import unittest
from pathlib import Path

ORDER = ('test_landing', 'test_spec_video', 'test_changelog', 'test_check', 'test_changelog_feed', 'test_pricing')


def cases(suite):
    for test in suite:
        if isinstance(test, unittest.TestSuite):
            yield from cases(test)
        else:
            yield test


def discover():
    suite = unittest.defaultTestLoader.discover(str(Path(__file__).resolve().parent), 'test_*.py')
    tests = {}
    for test in cases(suite):
        if test.id() in tests:
            raise ValueError(f'duplicate test: {test.id()}')
        tests[test.id()] = test
    if not tests:
        raise ValueError('no tests discovered')
    return tests


class Result(unittest.TestResult):
    def __init__(self):
        super().__init__()
        self.completed = []

    def stopTest(self, test):
        super().stopTest(test)
        self.completed.append(test.id())


def worker(pipe):
    tests = discover()
    while (name := pipe.recv()) is not None:
        result = Result()
        unittest.TestSuite([tests[name]]).run(result)
        for test, detail in result.errors + result.failures:
            print(test, detail, file=sys.stderr, flush=True)
        for test in result.unexpectedSuccesses:
            print('Unexpected success:', test, file=sys.stderr, flush=True)
        pipe.send((result.completed, result.wasSuccessful(), len(result.skipped)))
    pipe.close()


def priority(name):
    module = name.split('.')[0]
    return ORDER.index(module) if module in ORDER else len(ORDER)


def run(tests, jobs):
    pending = iter(sorted(tests, key=priority))
    workers = {}
    active = {}
    completed = set()
    skipped = 0
    success = True
    ctx = multiprocessing.get_context('spawn')
    try:
        for _ in range(jobs):
            pipe, child = ctx.Pipe()
            process = ctx.Process(target=worker, args=(child,))
            process.start()
            child.close()
            workers[pipe] = process
            active[pipe] = next(pending)
            pipe.send(active[pipe])
        while active:
            for pipe in wait(active):
                name = active.pop(pipe)
                try:
                    ids, passed, count = pipe.recv()
                except EOFError:
                    raise RuntimeError(f'worker stopped during {name}') from None
                if ids != [name]:
                    raise RuntimeError(f'expected {name}, got {ids}')
                completed.add(name)
                skipped += count
                success &= passed
                following = next(pending, None)
                pipe.send(following)
                if following is not None:
                    active[pipe] = following
        deadline = time.monotonic() + 30
        for pipe, process in workers.items():
            process.join(max(0, deadline - time.monotonic()))
            if process.is_alive():
                raise RuntimeError('worker shutdown timed out')
            if process.exitcode != 0:
                raise RuntimeError(f'worker exit {process.exitcode}')
            try:
                pipe.recv()
            except EOFError:
                continue
            raise RuntimeError('extra worker report')
        if completed != tests.keys():
            raise RuntimeError('test IDs differ from discovery')
        return success, skipped
    finally:
        for pipe, process in workers.items():
            pipe.close()
            if process.is_alive():
                process.kill()
            process.join()


def main():
    parser = argparse.ArgumentParser(description='Run site checker tests in persistent processes.')
    parser.add_argument('--plan', action='store_true')
    parser.add_argument('-j', type=int, default=os.getenv('SITE_TEST_JOBS', os.cpu_count() or 1))
    args = parser.parse_args()
    if args.j < 1:
        parser.error('jobs must be positive')
    start = time.monotonic()
    tests = discover()
    if args.plan:
        print(*sorted(tests), sep='\n')
        return 0
    jobs = min(args.j, len(tests))
    success, skipped = run(tests, jobs)
    print(f'Ran {len(tests)} tests in {time.monotonic() - start:.3f}s ({jobs} workers)', file=sys.stderr)
    print(('OK' if success else 'FAILED') + (f' (skipped={skipped})' if skipped else ''), file=sys.stderr)
    return int(not success)


if __name__ == '__main__':
    signal.signal(signal.SIGTERM, lambda sig, frame: sys.exit(128 + sig))
    sys.exit(main())
