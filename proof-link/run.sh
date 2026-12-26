#!/bin/bash
set -e
swiftc $1/ios/Watch{Build,Envelope,LinkCore}.swift $1/tests/main.swift -o /tmp/watch-link
/tmp/watch-link
